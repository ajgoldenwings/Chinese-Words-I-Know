import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { Amplify } from 'aws-amplify';
import {
  confirmResetPassword,
  confirmSignUp,
  getCurrentUser,
  resendSignUpCode,
  resetPassword,
  signIn,
  signOut,
  signUp,
} from 'aws-amplify/auth';
import { environment } from '../../environments/environment';

export interface AuthConfig {
  userPoolId: string;
  userPoolClientId: string;
  region: string;
}

/** Cognito settings. Defaults to the build environment; tests can override it. */
export const AUTH_CONFIG = new InjectionToken<AuthConfig>('AUTH_CONFIG', {
  providedIn: 'root',
  factory: () => ({
    userPoolId: environment.userPoolId,
    userPoolClientId: environment.userPoolClientId,
    region: environment.region,
  }),
});

/** Which field an error belongs to, when the treatment is inline. */
export type AuthField = 'email' | 'password' | 'code';

/** Error treatment from ux/error-handling.md. */
export type AuthFailure =
  | { treatment: 'inline'; field: AuthField; message: string }
  | { treatment: 'modal'; message: string; actionLabel: string; goTo?: 'confirm' | 'sign-in' | 'forgot' }
  | { treatment: 'toast'; message: string };
/** The call that failed. Some Cognito errors mean different things in different calls. */
export type AuthOperation = 'sign-in' | 'sign-up' | 'confirm' | 'resend' | 'forgot' | 'reset';

export type AuthResult<T = void> = { ok: true; value: T } | { ok: false; failure: AuthFailure };

/** Where a sign-up or sign-in left off. */
export type SignUpStep = 'confirm' | 'done';
export type SignInStep = 'done' | 'confirm-sign-up' | 'reset-password';

/** Mirrors the password policy of the user pool in infra/lib/stateful-stack.ts. */
export const PASSWORD_HELP = 'At least 8 characters, with upper and lower case letters, a number, and a symbol such as ! or ?.';
export const PASSWORD_POLICY_MESSAGE =
  'Please choose a password with at least 8 characters, including upper and lower case letters, a number, and a symbol such as ! or ?.';

/** Returns a plain-language reason when the password breaks the pool's policy, or null when it is fine. */
export function passwordProblem(password: string): string | null {
  const ok =
    password.length >= 8 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9\s]/.test(password);
  return ok ? null : PASSWORD_POLICY_MESSAGE;
}

/** The account must choose a new password before it can sign in. */
export const RESET_REQUIRED_FAILURE: AuthFailure = {
  treatment: 'modal',
  message: 'You need to choose a new password before you can sign in.',
  actionLabel: 'Reset password',
  goTo: 'forgot',
};

const NOT_SET_UP = 'Saving to the cloud is not set up in this version of the app yet.';

/**
 * Account flows on top of Amplify Auth. Amplify is configured only when the
 * user pool values are present; otherwise every call fails with a plain message.
 * Errors are mapped to parent-friendly text and a treatment. Raw errors are logged only.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly config = inject(AUTH_CONFIG);
  private readonly _email = signal<string | null>(null);
  private readonly _busy = signal(false);
  private initialised = false;

  /** True when Cognito values are set and Amplify is configured. */
  readonly configured = computed(() => this.isConfigured());
  /** Email of the signed-in account, or null when signed out. */
  readonly email = this._email.asReadonly();
  readonly signedIn = computed(() => this._email() !== null);
  readonly busy = this._busy.asReadonly();

  private isConfigured(): boolean {
    return !!this.config.userPoolId && !!this.config.userPoolClientId;
  }

  /** Configures Amplify once, only when the values are set. Returns false when not set up. */
  private ensureConfigured(): boolean {
    if (!this.isConfigured()) return false;
    if (!this.initialised) {
      Amplify.configure({
        Auth: {
          Cognito: {
            userPoolId: this.config.userPoolId,
            userPoolClientId: this.config.userPoolClientId,
          },
        },
      });
      this.initialised = true;
    }
    return true;
  }

  /** Restores the signed-in state from stored tokens. Never throws. */
  async restore(): Promise<void> {
    if (!this.ensureConfigured()) return;
    try {
      const user = await getCurrentUser();
      this._email.set(user.signInDetails?.loginId ?? user.username);
    } catch {
      this._email.set(null);
    }
  }

  signUp(email: string, password: string): Promise<AuthResult<SignUpStep>> {
    return this.run('sign-up', async () => {
      const out = await signUp({
        username: email.trim(),
        password,
        options: { userAttributes: { email: email.trim() } },
      });
      return out.nextStep.signUpStep === 'DONE' ? 'done' : 'confirm';
    });
  }

  confirmSignUp(email: string, code: string): Promise<AuthResult> {
    return this.run('confirm', async () => {
      await confirmSignUp({ username: email.trim(), confirmationCode: code.trim() });
    });
  }

  resendCode(email: string): Promise<AuthResult> {
    return this.run('resend', async () => {
      await resendSignUpCode({ username: email.trim() });
    });
  }

  signIn(email: string, password: string): Promise<AuthResult<SignInStep>> {
    return this.run('sign-in', async () => {
      const username = email.trim();
      let out;
      try {
        out = await signIn({ username, password });
      } catch (err) {
        if (errorName(err) !== 'UserAlreadyAuthenticatedException') throw err;
        // A session is still stored on this device. It must not stand in for the password
        // the parent just typed, so clear it and check the typed credentials.
        await signOut();
        out = await signIn({ username, password });
      }
      // Amplify returns these two as steps, not as errors.
      if (out.nextStep.signInStep === 'CONFIRM_SIGN_UP') return 'confirm-sign-up';
      if (out.nextStep.signInStep === 'RESET_PASSWORD') return 'reset-password';
      if (!out.isSignedIn) throw new Error(`Unsupported sign-in step ${out.nextStep.signInStep}`);
      this._email.set(username);
      return 'done';
    });
  }

  /** Sends a reset code to the email address. */
  requestPasswordReset(email: string): Promise<AuthResult> {
    return this.run('forgot', async () => {
      await resetPassword({ username: email.trim() });
    });
  }

  confirmPasswordReset(email: string, code: string, newPassword: string): Promise<AuthResult> {
    return this.run('reset', async () => {
      await confirmResetPassword({
        username: email.trim(),
        confirmationCode: code.trim(),
        newPassword,
      });
    });
  }

  /** Clears tokens. Local progress stays on the device. Signs out locally even if the network fails. */
  async signOut(): Promise<AuthResult> {
    this._email.set(null);
    if (!this.ensureConfigured()) return { ok: true, value: undefined };
    try {
      await signOut();
    } catch (err) {
      console.warn('Sign out failed', err);
    }
    return { ok: true, value: undefined };
  }

  private async run<T>(operation: AuthOperation, action: () => Promise<T>): Promise<AuthResult<T>> {
    if (!this.ensureConfigured()) {
      return { ok: false, failure: { treatment: 'modal', message: NOT_SET_UP, actionLabel: 'OK' } };
    }
    this._busy.set(true);
    try {
      return { ok: true, value: await action() };
    } catch (err) {
      console.warn('Account request failed', err);
      return { ok: false, failure: toFailure(err, operation) };
    } finally {
      this._busy.set(false);
    }
  }
}

function errorName(err: unknown): string {
  return typeof err === 'object' && err !== null && 'name' in err ? String((err as { name: unknown }).name) : '';
}

/** Maps an Amplify/Cognito error to plain text for a parent and a treatment. */
export function toFailure(err: unknown, operation?: AuthOperation): AuthFailure {
  const name = errorName(err);
  // Calls where the same Cognito error needs a different message or has no password field to show it on.
  if (name === 'InvalidParameterException' && operation === 'forgot') {
    return {
      treatment: 'modal',
      message:
        'We could not send a reset code to that email. If you have not verified it yet, sign in and enter the code we email you.',
      actionLabel: 'Sign in',
      goTo: 'sign-in',
    };
  }
  if ((name === 'InvalidParameterException' && operation === 'resend') || (name === 'NotAuthorizedException' && operation === 'confirm')) {
    return { treatment: 'modal', message: 'This email is already verified. Please sign in.', actionLabel: 'Sign in', goTo: 'sign-in' };
  }
  switch (name) {
    case 'InvalidParameterException':
    case 'InvalidPasswordException':
      return { treatment: 'inline', field: 'password', message: PASSWORD_POLICY_MESSAGE };
    case 'PasswordResetRequiredException':
      return RESET_REQUIRED_FAILURE;
    case 'UsernameExistsException':
      return {
        treatment: 'inline',
        field: 'email',
        message: 'There is already an account with this email. Try signing in instead.',
      };
    case 'CodeMismatchException':
      return { treatment: 'inline', field: 'code', message: 'That code does not match. Please check the email and try again.' };
    case 'ExpiredCodeException':
      return { treatment: 'inline', field: 'code', message: 'That code has expired. Ask for a new one and try again.' };
    case 'UserNotFoundException':
    case 'NotAuthorizedException':
      return {
        treatment: 'modal',
        message: 'The email or password is not right. Please check them and try again.',
        actionLabel: 'Try again',
      };
    case 'UserNotConfirmedException':
      return {
        treatment: 'modal',
        message: 'This email has not been verified yet. Enter the code we emailed you.',
        actionLabel: 'Enter code',
        goTo: 'confirm',
      };
    case 'LimitExceededException':
    case 'TooManyRequestsException':
    case 'TooManyFailedAttemptsException':
      return {
        treatment: 'modal',
        message: 'Too many tries. Please wait a few minutes and try again.',
        actionLabel: 'OK',
      };
    case 'NetworkError':
      return { treatment: 'toast', message: 'No internet connection. Please try again when you are online.' };
    default:
      return {
        treatment: 'modal',
        message: 'Something went wrong. Please try again in a moment.',
        actionLabel: 'Try again',
      };
  }
}
