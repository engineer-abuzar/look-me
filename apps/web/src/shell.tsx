import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import type { BrowserSession } from './auth-client.js';
import {
  ApiError,
  currentUser,
  login,
  logout,
  readSession,
  refresh,
  register,
  writeSession,
} from './auth-client.js';
import './styles.css';

type ViewState = 'checking' | 'anonymous' | 'authenticated';

export function AppShell(): React.JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState<ViewState>('checking');
  const [session, setSession] = useState<BrowserSession | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isRegister = location.pathname === '/register';
  const isAccount = location.pathname === '/account';

  useEffect(() => {
    let active = true;
    const restore = async (): Promise<void> => {
      const saved = readSession();
      if (!saved) {
        if (active) setState('anonymous');
        return;
      }
      try {
        await currentUser(saved.accessToken);
        if (active) {
          setSession(saved);
          setState('authenticated');
        }
      } catch (cause) {
        if (!(cause instanceof ApiError) || cause.status !== 401) {
          if (active) {
            setError(
              'Your saved session could not be checked. Check the connection and try again.',
            );
            setState('anonymous');
          }
          return;
        }
        try {
          const rotated = await refresh(saved.refreshToken);
          await currentUser(rotated.accessToken);
          writeSession(rotated);
          if (active) {
            setSession(rotated);
            setState('authenticated');
          }
        } catch (refreshError) {
          if (
            refreshError instanceof ApiError &&
            (refreshError.status === 401 || refreshError.status === 403)
          ) {
            writeSession(null);
          }
          if (active) {
            if (
              !(refreshError instanceof ApiError) ||
              (refreshError.status !== 401 && refreshError.status !== 403)
            ) {
              setError(
                'Your saved session could not be restored. Check the connection and try again.',
              );
            }
            setState('anonymous');
          }
        }
      }
    };
    void restore();
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      if (isRegister && form.get('adultConfirmed') !== 'on') {
        throw new Error('Please confirm that you are 18 years of age or older.');
      }
      const next = isRegister
        ? await register({
            email: formString(form, 'email'),
            displayName: formString(form, 'displayName'),
            password: formString(form, 'password'),
            adultConfirmed: true,
          })
        : await login({ email: formString(form, 'email'), password: formString(form, 'password') });
      writeSession(next);
      setSession(next);
      setState('authenticated');
      await navigate('/account');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request could not be completed');
    } finally {
      setBusy(false);
    }
  }

  async function signOut(): Promise<void> {
    if (!session) return;
    setBusy(true);
    try {
      await logout(session.refreshToken);
      writeSession(null);
      setSession(null);
      setState('anonymous');
      await navigate('/login');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link to="/" className="brand">
          Creator Membership
        </Link>
        <nav aria-label="Account">
          {state === 'authenticated' ? (
            <button className="link-button" onClick={() => void signOut()} disabled={busy}>
              Sign out
            </button>
          ) : state === 'anonymous' ? (
            <>
              <Link to="/login">Sign in</Link>
              <Link to="/register">Create account</Link>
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
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary-button" onClick={() => void signOut()} disabled={busy}>
                Sign out
              </button>
            </>
          ) : (
            <>
              <h1>Sign in required</h1>
              <Link to="/login">Continue to sign in</Link>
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
            <form className="auth-form" onSubmit={(event) => void submit(event)}>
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
              <Link to={isRegister ? '/login' : '/register'}>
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

function formString(form: FormData, name: string): string {
  const value = form.get(name);
  if (typeof value !== 'string') throw new Error('A required form field is missing');
  return value;
}
