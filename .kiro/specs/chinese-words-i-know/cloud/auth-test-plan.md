# Auth Test Plan
← [Cloud Infrastructure](infrastructure.md)

Covers sign up, verification, sign in, password reset and sign out, in the account panel (`account-panel.component.ts`) and `AuthService`.

## Layers

| Layer | File | What it proves |
|---|---|---|
| Unit | `tests/web/account.spec.ts` (`Password policy`, `Error mapping`, `AuthService stale session`) | Pure rules and error mapping |
| Component, Amplify mocked | `tests/web/account.spec.ts` (`Account panel`) | Panel behavior, including a successful password sign-in, which needs SRP from a real server |
| Integration | `tests/web/auth-integration.spec.ts` | Real Amplify, real `AuthService`, real panel. Only `fetch` is replaced by a fake Cognito that answers by operation. Confirms the error names and sign-in steps Amplify actually produces |
| Infrastructure | `infra/test/infra.test.ts` | The user pool password policy matches the on-screen rules |

Not covered: a live Cognito pool (needs AWS credentials and sends real email) and a successful sign-in against the fake (needs SRP). Run one manual pass against the deployed pool after changes to this flow.

## Cases

| # | Case | Expected | Layer |
|---|---|---|---|
| 1 | Sign in, wrong password | "Try again" dialog. Stays on sign-in. No code screen, no email sent. Cursor returns to the password field | Integration |
| 2 | Sign in, unknown email | Same answer as case 1 | Integration |
| 3 | Sign in, unverified account | Code screen, a new code is sent, toast says so | Integration |
| 4 | Sign in, reset required | Dialog "Reset password" opens the reset screen with the email kept | Integration |
| 5 | Sign in, throttled | "Too many tries" dialog | Integration |
| 6 | Sign in, offline | Toast, no dialog, panel stays open | Integration |
| 7 | Sign in, session already stored on device | Stored session is cleared and the typed password is checked | Unit |
| 8 | Sign in, success | Cloud sync on, panel closes | Component |
| 9 | Sign up, password without a symbol | Blocked before any request. Message names the symbol rule. Cursor on password | Integration |
| 10 | Sign up, pool still rejects password | Inline error on password, with the symbol rule | Integration |
| 11 | Sign up, email already used | Inline error on email, cursor on email | Integration |
| 12 | Sign up, then right and wrong code | Wrong code is an inline error. Right code returns to sign-in with a toast. Email and code are trimmed | Integration |
| 13 | Code for an already verified email | "Already verified" dialog opens sign-in | Integration |
| 14 | Forgot password, happy path | Email, then code and new password, then sign-in with a toast | Integration |
| 15 | Forgot password, unverified email | Dialog explains it. Not a hidden inline error | Integration |
| 16 | Reset, expired or wrong code | Inline error on the code field | Integration |
| 17 | Reset, new password without a symbol | Blocked before any request | Integration |
| 18 | Empty or malformed fields | Inline errors, no request | Component |
| 19 | Escape key | Closes the panel | Integration |
| 20 | Close during code screen, reopen | Code screen is kept. Password is cleared | Integration |
| 21 | Close on sign-in, reopen | Password is cleared | Integration |
| 22 | New screen opens | Cursor is in its first field | Integration |
| 23 | Logout | Signs out, cloud sync off, word progress unchanged | Component |
| 24 | Unmapped error | Plain message, no raw text | Unit |
| 25 | Pool policy | Equals the on-screen rules | Infrastructure |

## Defects found and fixed

1. Wrong password opened "Check your email". Every dialog button on sign-in was wired to the code screen.
2. The pool requires a symbol, but the hint, the check and the error text did not mention it.
3. On Forgot password, an error for an unverified email was set on a password field that screen does not show, so nothing appeared.
4. An already verified email showed "email or password is not right" on the code screen.
5. A reset-required account showed "Something went wrong". Amplify returns it as a sign-in step, not an error.
6. Signing in with an unverified account showed "We emailed a code" but sent none.
7. A session left on the device was accepted as a successful sign-in without checking the typed password.
8. No focus handling, no Escape, and a stray tap outside the panel dropped the code screen.
