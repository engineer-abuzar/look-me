import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AuthShell } from './auth-shell.js';
import { AuthShellView } from './auth-shell-view.js';

describe('web app shell', () => {
  it('renders the connected authentication journey', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <AuthShell />
      </MemoryRouter>,
    );
    expect(markup).toContain('Creator Membership');
    expect(markup).toContain('Welcome back');
    expect(markup).toContain('Sign in');
  });

  it('offers creator onboarding from the authenticated account page', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <AuthShellView
          state="authenticated"
          session={{
            accessToken: 'access-token',
            refreshToken: 'refresh-token',
            user: { id: 'user-1', email: 'person@example.test', displayName: 'Person' },
          }}
          error=""
          busy={false}
          isRegister={false}
          isAccount
          onSubmit={() => undefined}
          onSignOut={() => undefined}
        />
      </MemoryRouter>,
    );
    expect(markup).toContain('Become a creator');
    expect(markup).toContain('href="/creator/onboarding"');
  });
});
