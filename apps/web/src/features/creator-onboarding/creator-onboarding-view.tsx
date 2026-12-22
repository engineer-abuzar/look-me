import Link from 'next/link';
import type { CreatorApplicationResponse } from '@creator/api-types';

type SessionState = 'checking' | 'anonymous' | 'authenticated';
type ApplicationState = 'loading' | 'empty' | 'loaded' | 'error';

export interface CreatorOnboardingViewProps {
  sessionState: SessionState;
  applicationState: ApplicationState;
  application: CreatorApplicationResponse | null;
  error: string;
  sessionExpired: boolean;
  submitting: boolean;
  busy: boolean;
  onSignOut: () => void;
  onRetry: () => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

export function CreatorOnboardingView({
  sessionState,
  applicationState,
  application,
  error,
  sessionExpired,
  submitting,
  busy,
  onSignOut,
  onRetry,
  onSubmit,
}: CreatorOnboardingViewProps): React.JSX.Element {
  return (
    <main className="page-shell">
      <header className="topbar">
        <Link href="/" className="brand">
          Creator Membership
        </Link>
        <nav aria-label="Account">
          {sessionState === 'authenticated' ? (
            <>
              <Link href="/account">Account</Link>
              <button className="link-button" onClick={onSignOut} disabled={busy}>
                Sign out
              </button>
            </>
          ) : sessionState === 'anonymous' ? (
            <Link href="/login">Sign in</Link>
          ) : (
            <span>Checking session…</span>
          )}
        </nav>
      </header>

      <section className="content-card creator-content-card" aria-labelledby="creator-heading">
        {sessionState === 'checking' ? (
          <p role="status">Checking your session…</p>
        ) : sessionState === 'anonymous' ? (
          <>
            <p className="eyebrow">CREATOR ONBOARDING</p>
            <h1 id="creator-heading">Sign in required</h1>
            <p className="muted">Sign in to apply for a creator profile.</p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <Link href="/login">Continue to sign in</Link>
          </>
        ) : (
          <>
            <p className="eyebrow">CREATOR ONBOARDING</p>
            <h1 id="creator-heading">Become a creator</h1>
            <p className="muted">
              Apply with your public profile details. Your application status is loaded from your
              account.
            </p>
            {applicationState === 'loading' ? (
              <p role="status">Loading your creator application…</p>
            ) : applicationState === 'error' ? (
              <>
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
              </>
            ) : applicationState === 'empty' ? (
              <form className="creator-form" onSubmit={onSubmit}>
                <label>
                  Creator handle
                  <input
                    name="handle"
                    autoComplete="nickname"
                    required
                    aria-describedby="handle-help"
                  />
                </label>
                <p className="field-help" id="handle-help">
                  Your handle must be unique.
                </p>
                <label>
                  Bio
                  <textarea name="bio" rows={3} required />
                </label>
                <label>
                  About
                  <textarea name="about" rows={5} required />
                </label>
                <label>
                  Categories
                  <input
                    name="categories"
                    required
                    aria-describedby="categories-help"
                    placeholder="For example: art, design"
                  />
                </label>
                <p className="field-help" id="categories-help">
                  Enter one or more categories separated by commas.
                </p>
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
                {sessionExpired && <Link href="/login">Sign in again</Link>}
                <button
                  className="primary-button"
                  type="submit"
                  disabled={submitting || busy || sessionExpired}
                >
                  {submitting ? 'Submitting…' : 'Submit application'}
                </button>
              </form>
            ) : applicationState === 'loaded' && application ? (
              <section className="creator-application" aria-labelledby="application-status-heading">
                <h2 id="application-status-heading">Your application</h2>
                <dl>
                  <div>
                    <dt>Application status</dt>
                    <dd>{formatStatus(application.status)}</dd>
                  </div>
                  <div>
                    <dt>Payout KYC</dt>
                    <dd>{formatStatus(application.payoutKycStatus)}</dd>
                  </div>
                  <div>
                    <dt>Handle</dt>
                    <dd>{application.handle}</dd>
                  </div>
                  <div>
                    <dt>Categories</dt>
                    <dd>{application.categories.join(', ')}</dd>
                  </div>
                  <div>
                    <dt>Bio</dt>
                    <dd>{application.bio || 'Not provided'}</dd>
                  </div>
                  <div>
                    <dt>About</dt>
                    <dd>{application.about || 'Not provided'}</dd>
                  </div>
                </dl>
                {application.status === 'PENDING_VERIFICATION' && (
                  <p className="creator-gate-note" role="status">
                    Your application is pending. Paid offers and payouts remain unavailable until
                    the server confirms the required identity verification and payout KYC.
                  </p>
                )}
                {application.status === 'ACTIVE' && (
                  <p>
                    <Link href="/creator/content-library">Open your content library</Link>
                  </p>
                )}
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
              </section>
            ) : (
              <p className="form-error" role="alert">
                Creator application details are unavailable. Try loading your application again.
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function formatStatus(status: string): string {
  return status
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
