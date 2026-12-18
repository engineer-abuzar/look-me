import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppShell } from './shell.js';

describe('web app shell', () => {
  it('renders the neutral application shell', () => {
    const markup = renderToStaticMarkup(<AppShell />);
    expect(markup).toContain('Creator Membership Platform');
  });
});
