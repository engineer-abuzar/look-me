import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="page-shell">
      <section className="content-card">
        <h1>Page not found</h1>
        <p className="muted">The requested page does not exist.</p>
        <Link href="/">Return to sign in</Link>
      </section>
    </main>
  );
}
