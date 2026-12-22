import Link from 'next/link';
import type { TextPostResponse } from '@creator/api-types';

type SessionState = 'checking' | 'anonymous' | 'authenticated';
type PostsState = 'loading' | 'empty' | 'loaded' | 'error';

export interface ContentLibraryViewProps {
  sessionState: SessionState;
  postsState: PostsState;
  posts: TextPostResponse[];
  nextCursor: string | null;
  error: string;
  loadMoreError: string;
  loadingMore: boolean;
  sessionExpired: boolean;
  busy: boolean;
  onSignOut: () => void;
  onRetry: () => void;
  onLoadMore: () => void;
}

export function ContentLibraryView({
  sessionState,
  postsState,
  posts,
  nextCursor,
  error,
  loadMoreError,
  loadingMore,
  sessionExpired,
  busy,
  onSignOut,
  onRetry,
  onLoadMore,
}: ContentLibraryViewProps): React.JSX.Element {
  return (
    <main className="page-shell">
      <header className="topbar">
        <Link href="/" className="brand">
          Creator Membership
        </Link>
        <nav aria-label="Account">
          <Link href="/account">Account</Link>
          {sessionState === 'authenticated' ? (
            <button className="link-button" onClick={onSignOut} disabled={busy}>
              Sign out
            </button>
          ) : sessionState === 'anonymous' ? (
            <Link href="/login">Sign in</Link>
          ) : (
            <span>Checking session…</span>
          )}
        </nav>
      </header>

      <section className="content-library" aria-labelledby="content-library-heading">
        {sessionState === 'checking' ? (
          <p role="status">Checking your session…</p>
        ) : sessionState === 'anonymous' ? (
          <>
            <p className="eyebrow">CREATOR WORKSPACE</p>
            <h1 id="content-library-heading">Content library</h1>
            <p className="muted">Sign in to view your published public text posts.</p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <Link href="/login">Continue to sign in</Link>
          </>
        ) : (
          <>
            <Link className="content-library-back" href="/creator/onboarding">
              Creator profile
            </Link>
            <div className="content-library-heading">
              <div>
                <p className="eyebrow">CREATOR WORKSPACE</p>
                <h1 id="content-library-heading">Content library</h1>
                <p className="muted">
                  Your published public text posts, loaded from your creator account.
                </p>
              </div>
            </div>

            {postsState === 'loading' ? (
              <p className="content-library-state" role="status">
                Loading your posts…
              </p>
            ) : postsState === 'error' ? (
              <div className="content-library-state">
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
                {sessionExpired ? (
                  <Link href="/login">Sign in again</Link>
                ) : (
                  <button className="primary-button" type="button" onClick={onRetry}>
                    Try again
                  </button>
                )}
              </div>
            ) : postsState === 'empty' ? (
              <p className="content-library-state" role="status">
                You haven’t published any public text posts yet.
              </p>
            ) : (
              <div className="content-library-results">
                <div className="content-post-grid" aria-label="Published public text posts">
                  {posts.map((post) => (
                    <article className="content-post-card" key={post.id}>
                      <p className="content-post-type">TEXT POST</p>
                      <p className="content-post-preview">{post.body}</p>
                      <div className="content-post-meta">
                        <time dateTime={post.publishedAt}>
                          {formatPublishedDate(post.publishedAt)}
                        </time>
                        <span className="content-post-badge">Published</span>
                        <span className="content-post-badge content-post-badge-public">Public</span>
                      </div>
                    </article>
                  ))}
                </div>
                {nextCursor && (
                  <div className="content-library-more">
                    {loadMoreError && (
                      <p className="form-error" role="alert">
                        {loadMoreError}
                      </p>
                    )}
                    {sessionExpired ? (
                      <Link href="/login">Sign in again</Link>
                    ) : (
                      <button
                        className="primary-button"
                        type="button"
                        onClick={onLoadMore}
                        disabled={loadingMore}
                      >
                        {loadingMore ? 'Loading…' : loadMoreError ? 'Try again' : 'Load more posts'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function formatPublishedDate(publishedAt: string): string {
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(publishedAt));
}
