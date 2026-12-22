import Link from 'next/link';
import type { BrowserSession } from './api/auth-client';

type SessionState = 'checking' | 'anonymous' | 'authenticated';

interface AuthShellViewProps {
  state: SessionState;
  session: BrowserSession | null;
  error: string;
  busy: boolean;
  isRegister: boolean;
  isAccount: boolean;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onSignOut: () => void;
}

export function AuthShellView({
  state,
  session,
  error,
  busy,
  isRegister,
  isAccount,
  onSubmit,
  onSignOut,
}: AuthShellViewProps): React.JSX.Element {
  return (
    <main className="page-shell">
      <header className="topbar">
        <Link href="/" className="brand">
          Creator Membership
        </Link>
        <nav aria-label="Account">
          {state === 'authenticated' ? (
            <button className="link-button" onClick={onSignOut} disabled={busy}>
              Sign out
            </button>
          ) : state === 'anonymous' ? (
            <>
              <Link href="/login">Sign in</Link>
              <Link href="/register">Create account</Link>
            </>
          ) : (
            <span>Checking session…</span>
          )}
        </nav>
      </header>

      <section className="content-card">
        {isAccount ? (
          state === 'authenticated' && session ? (
            <>
              <p className="eyebrow">YOUR ACCOUNT</p>
              <h1>Welcome, {session.user.displayName}</h1>
              <p className="muted">Signed in as {session.user.email}</p>
              <p>Your account session is active.</p>
              <p>
                <Link href="/creator/onboarding">Become a creator</Link>
              </p>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary-button" onClick={onSignOut} disabled={busy}>
                Sign out
              </button>
            </>
          ) : (
            <>
              <h1>Sign in required</h1>
              <Link href="/login">Continue to sign in</Link>
            </>
          )
        ) : (
          <>
            <p className="eyebrow">YOUR CREATOR MEMBERSHIP ACCOUNT</p>
            <h1>{isRegister ? 'Create your account' : 'Welcome back'}</h1>
            <p className="muted">
              {isRegister
                ? 'Join with one account for your visitor and creator activity.'
                : 'Sign in to continue to your account.'}
            </p>
            <form className="auth-form" onSubmit={onSubmit}>
              {isRegister && (
                <label>
                  Display name
                  <input
                    name="displayName"
                    autoComplete="name"
                    minLength={1}
                    maxLength={80}
                    required
                  />
                </label>
              )}
              <label>
                Email
                <input name="email" type="email" autoComplete="email" maxLength={254} required />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  minLength={isRegister ? 12 : 1}
                  maxLength={128}
                  required
                />
              </label>
              {isRegister && (
                <label className="age-check">
                  <input name="adultConfirmed" type="checkbox" required />I confirm that I am 18
                  years of age or older.
                </label>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button
                className="primary-button"
                type="submit"
                disabled={busy || state === 'checking'}
              >
                {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
              </button>
            </form>
            <p className="switch-link">
              {isRegister ? 'Already have an account?' : 'New here?'}{' '}
              <Link href={isRegister ? '/login' : '/register'}>
                {isRegister ? 'Sign in' : 'Create an account'}
              </Link>
            </p>
            <p className="legal-note">
              Age confirmation is a self-declaration. It is not identity or age verification.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
