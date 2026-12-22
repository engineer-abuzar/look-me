import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ContentLibraryView } from './content-library-view';
import type { ContentLibraryViewProps } from './content-library-view';

const baseProps: ContentLibraryViewProps = {
  sessionState: 'authenticated' as const,
  postsState: 'empty' as const,
  posts: [],
  nextCursor: null,
  error: '',
  loadMoreError: '',
  loadingMore: false,
  sessionExpired: false,
  busy: false,
  onSignOut: vi.fn(),
  onRetry: vi.fn(),
  onLoadMore: vi.fn(),
};

function renderView(props: Partial<ContentLibraryViewProps> = {}): string {
  return renderToStaticMarkup(createElement(ContentLibraryView, { ...baseProps, ...props }));
}

describe('content library view', () => {
  it('renders the loading, empty, and recoverable error states', () => {
    expect(renderView({ postsState: 'loading' })).toContain('Loading your posts…');
    expect(renderView()).toContain('You haven’t published any public text posts yet.');
    const errorMarkup = renderView({
      postsState: 'error',
      error: 'The service is unavailable.',
    });
    expect(errorMarkup).toContain('The service is unavailable.');
    expect(errorMarkup).toContain('Try again');
  });

  it('renders real post text, publication date, and public published visibility', () => {
    const post = {
      id: 'post-1',
      creatorId: 'creator-1',
      type: 'TEXT',
      body: 'A real published text post',
      access: 'PUBLIC',
      status: 'PUBLISHED',
      publishedAt: '2026-12-21T12:00:00.000Z',
      createdAt: '2026-12-21T12:00:00.000Z',
    } as const;
    const markup = renderView({
      postsState: 'loaded',
      posts: [post],
      nextCursor: 'post-2',
    });

    expect(markup).toContain('A real published text post');
    expect(markup).toContain('Dec 21, 2026');
    expect(markup).toContain('Published');
    expect(markup).toContain('Public');
    expect(markup).toContain('Load more posts');
  });

  it('requires sign-in before displaying creator posts', () => {
    const markup = renderView({ sessionState: 'anonymous' });
    expect(markup).toContain('Sign in to view your published public text posts.');
    expect(markup).toContain('Continue to sign in');
    expect(markup).not.toContain('content-post-grid');
  });
});
