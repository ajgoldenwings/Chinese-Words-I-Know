import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_STORAGE, MemoryStorage } from '@shared/store';
import { NotificationService } from '../../src/web/app/components';
import { HomeComponent } from '../../src/web/app/screens/home/home.component';
import { AUTH_CONFIG, AuthService } from '../../src/web/app/services/auth.service';

/**
 * Integration tests: the real Amplify client, the real AuthService and the real account panel.
 * Only `fetch` is replaced, by a fake Cognito endpoint that answers by operation name
 * (the `x-amz-target` header). This checks the error names Amplify actually raises.
 * A successful password sign-in needs SRP math from a real server, so it stays in account.spec.ts.
 */

type Reply = { status?: number; body?: object; throws?: Error };
type Handler = Reply | ((body: Record<string, unknown>) => Reply);

const OK_DELIVERY = { CodeDeliveryDetails: { Destination: 'a***@b.co', DeliveryMedium: 'EMAIL', AttributeName: 'email' } };
const cognitoError = (type: string, message = type): Reply => ({ status: 400, body: { __type: type, message } });

class FakeCognito {
  readonly requests: { op: string; body: Record<string, unknown> }[] = [];
  private readonly handlers = new Map<string, Handler>();
  on(op: string, handler: Handler): this {
    this.handlers.set(op, handler);
    return this;
  }
  count(op: string): number {
    return this.requests.filter((r) => r.op === op).length;
  }
  last(op: string): Record<string, unknown> | undefined {
    return this.requests.filter((r) => r.op === op).at(-1)?.body;
  }
  fetch = async (_url: unknown, init: { headers: Record<string, string>; body: string }): Promise<Response> => {
    const op = (init.headers['x-amz-target'] ?? '').split('.').pop() ?? '';
    const body = JSON.parse(init.body) as Record<string, unknown>;
    this.requests.push({ op, body });
    const h = this.handlers.get(op);
    if (!h) throw new Error(`Unexpected Cognito call: ${op}`);
    const reply = typeof h === 'function' ? h(body) : h;
    if (reply.throws) throw reply.throws;
    return new Response(JSON.stringify(reply.body ?? {}), {
      status: reply.status ?? 200,
      headers: { 'content-type': 'application/x-amz-json-1.1' },
    });
  };
}

const CONFIG = { userPoolId: 'us-east-1_pool', userPoolClientId: 'client', region: 'us-east-1' };
let cognito: FakeCognito;

beforeEach(() => {
  cognito = new FakeCognito();
  vi.stubGlobal('fetch', cognito.fetch);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

async function open() {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '', component: HomeComponent }]),
      { provide: APP_STORAGE, useValue: new MemoryStorage() },
      { provide: AUTH_CONFIG, useValue: CONFIG },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/');
  harness.detectChanges();
  const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const click = (id: string) => {
    q(id)!.click();
    harness.detectChanges();
  };
  const type = (id: string, value: string) => {
    const el = q(id) as HTMLInputElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    harness.detectChanges();
  };
  const auth = TestBed.inject(AuthService);
  // Amplify retries network and throttling failures with a short backoff, so wait until the call ends.
  const settle = async () => {
    await new Promise((r) => setTimeout(r, 5));
    await vi.waitFor(() => expect(auth.busy()).toBe(false), { timeout: 8000, interval: 10 });
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 5));
      harness.detectChanges();
    }
  };
  const submit = async () => {
    click('account-submit');
    await settle();
  };
  const notes = TestBed.inject(NotificationService);
  /** Taps the modal button, as a parent would. */
  const confirmModal = async () => {
    notes.confirmModal();
    harness.detectChanges();
    await settle();
  };
  click('settings');
  click('cloud-save');
  await settle();
  return { harness, q, click, type, submit, settle, notes, confirmModal };
}

const text = () => document.body.textContent ?? '';

describe('Auth integration: sign in', () => {
  it('a wrong password shows a retry dialog and stays on sign-in, with no code screen and no email sent', async () => {
    // This is the reported bug: "Try again" used to open the "Check your email" screen.
    cognito.on('InitiateAuth', cognitoError('NotAuthorizedException', 'Incorrect username or password.'));
    const { q, type, submit, notes, confirmModal } = await open();
    type('account-email', 'a@b.co');
    type('account-password', 'WrongPass1!');
    await submit();

    expect(notes.modal()?.actionLabel).toBe('Try again');
    expect(notes.modal()?.message).toContain('email or password is not right');
    await confirmModal();

    expect(q('account-code')).toBeNull();
    expect(document.getElementById('account-title')?.textContent).toContain('Sign in');
    expect(cognito.count('ResendConfirmationCode')).toBe(0);
    expect(document.activeElement?.id).toBe('account-password');
    expect(TestBed.inject(AuthService).signedIn()).toBe(false);
  });

  it('an unknown email gets the same answer as a wrong password', async () => {
    cognito.on('InitiateAuth', cognitoError('UserNotFoundException', 'User does not exist.'));
    const { q, type, submit, notes, confirmModal } = await open();
    type('account-email', 'nobody@b.co');
    type('account-password', 'WrongPass1!');
    await submit();
    expect(notes.modal()?.message).toContain('email or password is not right');
    await confirmModal();
    expect(q('account-code')).toBeNull();
  });

  it('an unverified account goes to the code screen and a new code is sent automatically', async () => {
    cognito.on('InitiateAuth', cognitoError('UserNotConfirmedException', 'User is not confirmed.'));
    cognito.on('ResendConfirmationCode', { body: OK_DELIVERY });
    const { q, type, submit, notes } = await open();
    type('account-email', ' a@b.co ');
    type('account-password', 'Passw0rd!');
    await submit();

    expect(q('account-code')).not.toBeNull();
    expect(document.getElementById('account-title')?.textContent).toContain('Check your email');
    expect(cognito.count('ResendConfirmationCode')).toBe(1);
    expect(cognito.last('ResendConfirmationCode')?.['Username']).toBe('a@b.co');
    expect(notes.toasts().map((t) => t.message)).toContain('A new code is on its way.');
  });

  it('a throttled sign-in tells the parent to wait', async () => {
    cognito.on('InitiateAuth', cognitoError('LimitExceededException', 'Attempt limit exceeded, please try after some time.'));
    const { type, submit, notes } = await open();
    type('account-email', 'a@b.co');
    type('account-password', 'Passw0rd!');
    await submit();
    expect(notes.modal()?.message).toContain('Too many tries');
  });

  it('a lost connection shows a toast and no dialog', async () => {
    cognito.on('InitiateAuth', { throws: new TypeError('Failed to fetch') });
    const { q, type, submit, notes } = await open();
    type('account-email', 'a@b.co');
    type('account-password', 'Passw0rd!');
    await submit();
    expect(notes.modal()).toBeNull();
    expect(notes.toasts().map((t) => t.message)).toContain('No internet connection. Please try again when you are online.');
    expect(q('account-panel')).not.toBeNull();
  });

  it('an account that must reset its password is sent to the reset screen', async () => {
    cognito.on('InitiateAuth', cognitoError('PasswordResetRequiredException', 'Password reset required for the user'));
    const { q, type, submit, notes, confirmModal } = await open();
    type('account-email', 'a@b.co');
    type('account-password', 'Passw0rd!');
    await submit();
    expect(notes.modal()?.actionLabel).toBe('Reset password');
    await confirmModal();
    expect(document.getElementById('account-title')?.textContent).toContain('Reset password');
    expect(q('account-go-sign-in')).not.toBeNull();
    expect((q('account-email') as HTMLInputElement).value).toBe('a@b.co');
  });
});

describe('Auth integration: sign up', () => {
  it('rejects a password without a symbol before calling Cognito, and says what is missing', async () => {
    const { q, click, type, submit } = await open();
    click('account-go-sign-up');
    type('account-email', 'a@b.co');
    type('account-password', 'Passw0rdx');
    await submit();
    expect(text()).toContain('a symbol');
    expect(cognito.count('SignUp')).toBe(0);
    expect(q('account-code')).toBeNull();
    expect(document.activeElement?.id).toBe('account-password');
  });

  it('shows the full password rules, including the symbol, as a hint', async () => {
    const { q, click } = await open();
    click('account-go-sign-up');
    expect(q('password-help')?.textContent).toContain('symbol');
  });

  it('shows the pool message inline when Cognito still rejects the password', async () => {
    cognito.on('SignUp', cognitoError('InvalidPasswordException', 'Password did not conform with policy'));
    const { q, click, type, submit } = await open();
    click('account-go-sign-up');
    type('account-email', 'a@b.co');
    type('account-password', 'Passw0rd!');
    await submit();
    expect(document.getElementById('account-password-error')?.textContent).toContain('symbol');
    expect(q('account-code')).toBeNull();
  });

  it('creates the account, verifies the code, and returns to sign in', async () => {
    cognito.on('SignUp', { body: { UserConfirmed: false, UserSub: 'u1', ...OK_DELIVERY } });
    cognito.on('ConfirmSignUp', (b) => (b['ConfirmationCode'] === '123456' ? {} : cognitoError('CodeMismatchException')));
    const { q, click, type, submit, notes } = await open();
    click('account-go-sign-up');
    type('account-email', ' a@b.co ');
    type('account-password', 'Passw0rd!');
    await submit();

    expect(cognito.last('SignUp')?.['Username']).toBe('a@b.co');
    expect(q('account-code')).not.toBeNull();

    type('account-code', '000000');
    await submit();
    expect(document.getElementById('account-code-error')?.textContent).toContain('code does not match');

    type('account-code', ' 123456 ');
    await submit();
    expect(cognito.last('ConfirmSignUp')?.['ConfirmationCode']).toBe('123456');
    expect(q('account-password')).not.toBeNull();
    expect(notes.toasts().map((t) => t.message)).toContain('Email verified. Please sign in.');
  });

  it('an email that already has an account fails inline on the email field', async () => {
    cognito.on('SignUp', cognitoError('UsernameExistsException', 'User already exists'));
    const { click, type, submit } = await open();
    click('account-go-sign-up');
    type('account-email', 'a@b.co');
    type('account-password', 'Passw0rd!');
    await submit();
    expect(document.getElementById('account-email-error')?.textContent).toContain('already an account');
    expect(document.activeElement?.id).toBe('account-email');
  });

  it('entering a code for an already verified email sends the parent to sign in', async () => {
    cognito.on('ConfirmSignUp', cognitoError('NotAuthorizedException', 'User cannot be confirmed. Current status is CONFIRMED'));
    cognito.on('SignUp', { body: { UserConfirmed: false, UserSub: 'u1', ...OK_DELIVERY } });
    const { q, click, type, submit, notes, confirmModal } = await open();
    click('account-go-sign-up');
    type('account-email', 'a@b.co');
    type('account-password', 'Passw0rd!');
    await submit();
    type('account-code', '123456');
    await submit();
    expect(notes.modal()?.message).toContain('already verified');
    expect(notes.modal()?.message).not.toContain('not right');
    await confirmModal();
    expect(q('account-password')).not.toBeNull();
    expect(q('account-code')).toBeNull();
  });
});

describe('Auth integration: forgot and reset password', () => {
  it('walks from email to code to a new password and back to sign in', async () => {
    cognito.on('ForgotPassword', { body: OK_DELIVERY });
    cognito.on('ConfirmForgotPassword', {});
    const { q, click, type, submit, notes } = await open();
    click('account-go-forgot');
    type('account-email', 'a@b.co');
    await submit();
    expect(q('account-code')).not.toBeNull();
    type('account-code', '123456');
    type('account-password', 'NewPassw0rd!');
    await submit();
    expect(cognito.last('ConfirmForgotPassword')?.['Password']).toBe('NewPassw0rd!');
    expect(notes.toasts().map((t) => t.message)).toContain('Password changed. Please sign in.');
    expect(q('account-go-forgot')).not.toBeNull();
  });

  it('an unverified email is explained in a dialog instead of failing silently', async () => {
    // Cognito answers InvalidParameterException. The forgot screen has no password field,
    // so an inline password message would never be seen.
    cognito.on(
      'ForgotPassword',
      cognitoError('InvalidParameterException', 'Cannot reset password for the user as there is no registered/verified email or phone_number'),
    );
    const { q, click, type, submit, notes, confirmModal } = await open();
    click('account-go-forgot');
    type('account-email', 'a@b.co');
    await submit();
    expect(notes.modal()?.message).toContain('could not send a reset code');
    expect(q('account-code')).toBeNull();
    await confirmModal();
    expect(q('account-password')).not.toBeNull();
    expect((q('account-email') as HTMLInputElement).value).toBe('a@b.co');
  });

  it('a wrong or expired reset code fails inline on the code field', async () => {
    cognito.on('ForgotPassword', { body: OK_DELIVERY });
    cognito.on('ConfirmForgotPassword', cognitoError('ExpiredCodeException'));
    const { click, type, submit } = await open();
    click('account-go-forgot');
    type('account-email', 'a@b.co');
    await submit();
    type('account-code', '123456');
    type('account-password', 'NewPassw0rd!');
    await submit();
    expect(document.getElementById('account-code-error')?.textContent).toContain('expired');
  });

  it('rejects a new password without a symbol before calling Cognito', async () => {
    cognito.on('ForgotPassword', { body: OK_DELIVERY });
    const { click, type, submit } = await open();
    click('account-go-forgot');
    type('account-email', 'a@b.co');
    await submit();
    type('account-code', '123456');
    type('account-password', 'NewPassw0rd');
    await submit();
    expect(text()).toContain('a symbol');
    expect(cognito.count('ConfirmForgotPassword')).toBe(0);
  });
});

describe('Auth integration: panel behavior', () => {
  it('moves focus to the first field of each screen', async () => {
    const { click, settle } = await open();
    expect(document.activeElement?.id).toBe('account-email');
    click('account-go-forgot');
    await settle();
    expect(document.activeElement?.id).toBe('account-email');
  });

  it('Escape closes the panel', async () => {
    const { q, harness } = await open();
    q('account-panel')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    harness.detectChanges();
    expect(q('account-panel')).toBeNull();
  });

  it('closing and reopening while waiting for a code keeps the code screen', async () => {
    cognito.on('SignUp', { body: { UserConfirmed: false, UserSub: 'u1', ...OK_DELIVERY } });
    const { q, click, type, submit, settle } = await open();
    click('account-go-sign-up');
    type('account-email', 'a@b.co');
    type('account-password', 'Passw0rd!');
    await submit();
    expect(q('account-code')).not.toBeNull();
    click('account-close');
    expect(q('account-panel')).toBeNull();
    click('cloud-save');
    await settle();
    expect(q('account-code')).not.toBeNull();
    expect((TestBed.inject(AuthService).signedIn())).toBe(false);
  });

  it('closing from the sign-in screen reopens on sign in with the password cleared', async () => {
    const { q, click, type, settle } = await open();
    type('account-email', 'a@b.co');
    type('account-password', 'Passw0rd!');
    click('account-close');
    click('cloud-save');
    await settle();
    expect((q('account-password') as HTMLInputElement).value).toBe('');
  });
});
