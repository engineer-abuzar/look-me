import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { AuthShellView } from './auth-shell-view';

describe('web app shell', () => {
  it('renders the connected authentication journey', () => {
    const markup = renderToStaticMarkup(
      createElement(AuthShellView, {
        state: 'anonymous',
        session: null,
        error: '',
        busy: false,
        isRegister: false,
        isAccount: false,
        onSubmit: () => undefined,
        onSignOut: () => undefined,
      }),
    );
    expect(markup).toContain('Creator Membership');
    expect(markup).toContain('Welcome back');
    expect(markup).toContain('Sign in');
  });

  it('offers creator onboarding from the authenticated account page', () => {
    const markup = renderToStaticMarkup(
      createElement(AuthShellView, {
        state: 'authenticated',
        session: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          user: { id: 'user-1', email: 'person@example.test', displayName: 'Person' },
        },
        error: '',
        busy: false,
        isRegister: false,
        isAccount: true,
        onSubmit: () => undefined,
        onSignOut: () => undefined,
      }),
    );
    expect(markup).toContain('Become a creator');
    expect(markup).toContain('href="/creator/onboarding"');
  });
});
