'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAdminSession } from './hooks/use-admin-session';

export function AdminProtectedScreen(): React.JSX.Element {
  const router = useRouter();
  const session = useAdminSession();

  async function signOut(): Promise<void> {
    if (await session.signOut()) router.replace('/admin/login');
  }

  if (session.state === 'checking') {
    return (
      <main className="page-shell">
        <p role="status">Checking administrator session…</p>
      </main>
    );
  }
  if (session.state === 'anonymous') {
    return (
      <main className="page-shell">
        <section className="content-card">
          <p className="eyebrow">RESTRICTED ACCESS</p>
          <h1>Administrator sign in required</h1>
          {session.error ? (
            <p className="form-error" role="alert">
              {session.error}
            </p>
          ) : null}
          <p className="muted">
            <Link href="/admin/login">Continue to administrator sign in</Link>
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <span className="brand">Creator Membership · Administration</span>
        <button
          className="link-button"
          type="button"
          onClick={() => void signOut()}
          disabled={session.busy}
        >
          Sign out
        </button>
      </header>
      <section className="content-card">
        <p className="eyebrow">AUTHENTICATED ADMINISTRATOR</p>
        <h1>Admin access verified</h1>
        <p className="muted">{session.session?.admin.email}</p>
        {session.error ? (
          <p className="form-error" role="alert">
            {session.error}
          </p>
        ) : null}
        <p className="legal-note">
          Administrator tools are not part of this authentication feature.
        </p>
      </section>
    </main>
  );
}
