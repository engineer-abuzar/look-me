import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { CreatorOnboardingView } from './creator-onboarding-view.js';
import type { CreatorOnboardingViewProps } from './creator-onboarding-view.js';

const baseProps: CreatorOnboardingViewProps = {
  sessionState: 'authenticated' as const,
  applicationState: 'empty' as const,
  application: null,
  error: '',
  sessionExpired: false,
  submitting: false,
  busy: false,
  onSignOut: vi.fn(),
  onRetry: vi.fn(),
  onSubmit: vi.fn(),
};

function renderView(props: Partial<CreatorOnboardingViewProps> = {}): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <CreatorOnboardingView {...baseProps} {...props} />
    </MemoryRouter>,
  );
}

describe('creator onboarding view', () => {
  it('renders the required profile application fields for an authenticated user', () => {
    const markup = renderView();
    expect(markup).toContain('Become a creator');
    expect(markup).toContain('name="handle"');
    expect(markup).toContain('name="bio"');
    expect(markup).toContain('name="about"');
    expect(markup).toContain('name="categories"');
    expect(markup).toContain('Submit application');
  });

  it('renders the persisted application status and verification restriction', () => {
    const markup = renderView({
      applicationState: 'loaded',
      application: {
        handle: 'maker',
        bio: 'A maker',
        about: 'About the maker',
        categories: ['art'],
        status: 'PENDING_VERIFICATION',
        payoutKycStatus: 'NOT_STARTED',
        createdAt: '2026-12-21T00:00:00.000Z',
      },
    });
    expect(markup).toContain('Pending Verification');
    expect(markup).toContain('Not Started');
    expect(markup).toContain('Paid offers and payouts remain unavailable');
  });

  it('prompts unauthenticated visitors to sign in before applying', () => {
    const markup = renderView({ sessionState: 'anonymous' });
    expect(markup).toContain('Sign in required');
    expect(markup).toContain('Continue to sign in');
    expect(markup).not.toContain('name="handle"');
  });

  it('offers reauthentication when the application request expires', () => {
    const markup = renderView({ error: 'Your session has expired.', sessionExpired: true });
    expect(markup).toContain('Sign in again');
    expect(markup).toContain('disabled=""');
  });
});
