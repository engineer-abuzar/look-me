'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAdminSession } from './hooks/use-admin-session';

export function AdminLoginScreen(): React.JSX.Element {
  const router = useRouter();
  const session = useAdminSession();

  useEffect(() => {
    if (session.state === 'authenticated') router.replace('/admin');
  }, [router, session.state]);

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const signedIn = await session.authenticate({
      email: formString(form, 'email'),
      password: formString(form, 'password'),
      totpCode: formString(form, 'totpCode'),
    });
    if (signedIn) router.replace('/admin');
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <span className="brand">Creator Membership · Administration</span>
      </header>
      <section className="content-card" aria-labelledby="admin-login-title">
        <p className="eyebrow">RESTRICTED ACCESS</p>
        <h1 id="admin-login-title">Administrator sign in</h1>
        <p className="muted">Use your administrator password and authenticator code.</p>
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          <label>
            Administrator email
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          <label>
            Authenticator code
            <input
              name="totpCode"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
            />
          </label>
          {session.error ? (
            <p className="form-error" role="alert">
              {session.error}
            </p>
          ) : null}
          <button className="primary-button" type="submit" disabled={session.busy}>
            {session.busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  );
}

function formString(form: FormData, name: string): string {
  const value = form.get(name);
  if (typeof value !== 'string') throw new Error('A required form field is missing');
  return value;
}
