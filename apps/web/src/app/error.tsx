'use client';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="page-shell">
      <section className="content-card" role="alert">
        <h1>Something went wrong</h1>
        <p className="muted">The page could not be loaded.</p>
        <button className="primary-button" type="button" onClick={() => reset()}>
          Try again
        </button>
      </section>
    </main>
  );
}
