import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AuthShell } from './auth-shell.js';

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
});
