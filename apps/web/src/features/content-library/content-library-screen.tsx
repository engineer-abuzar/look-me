'use client';

import { useEffect, useState } from 'react';
import type { TextPostResponse } from '@creator/api-types';
import { ContentApiError, getCreatorTextPosts } from './api/content-api';
import { ContentLibraryView } from './content-library-view';

type SessionState = 'checking' | 'anonymous' | 'authenticated';
type PostsState = 'loading' | 'empty' | 'loaded' | 'error';

interface ContentLibraryScreenProps {
  sessionState: SessionState;
  accessToken: string | null;
  sessionError: string;
  busy: boolean;
  onSignOut: () => void;
}

export function ContentLibraryScreen({
  sessionState,
  accessToken,
  sessionError,
  busy,
  onSignOut,
}: ContentLibraryScreenProps): React.JSX.Element {
  const [postsState, setPostsState] = useState<PostsState>('loading');
  const [posts, setPosts] = useState<TextPostResponse[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loadMoreError, setLoadMoreError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (sessionState !== 'authenticated' || !accessToken) return;
    let active = true;
    setPostsState('loading');
    setError('');
    setSessionExpired(false);

    void getCreatorTextPosts(accessToken)
      .then((page) => {
        if (!active) return;
        setPosts(page.items);
        setNextCursor(page.nextCursor);
        setPostsState(page.items.length === 0 ? 'empty' : 'loaded');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setSessionExpired(cause instanceof ContentApiError && cause.status === 401);
        setError(messageForError(cause));
        setPostsState('error');
      });

    return () => {
      active = false;
    };
  }, [accessToken, reloadCount, sessionState]);

  async function loadMore(): Promise<void> {
    if (!accessToken || !nextCursor || loadingMore) return;
    setLoadMoreError('');
    setLoadingMore(true);
    try {
      const page = await getCreatorTextPosts(accessToken, nextCursor);
      setPosts((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (cause) {
      setSessionExpired(cause instanceof ContentApiError && cause.status === 401);
      setLoadMoreError(messageForError(cause));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <ContentLibraryView
      sessionState={sessionState}
      postsState={postsState}
      posts={posts}
      nextCursor={nextCursor}
      error={error || sessionError}
      loadMoreError={loadMoreError}
      loadingMore={loadingMore}
      sessionExpired={sessionExpired}
      busy={busy}
      onSignOut={onSignOut}
      onRetry={() => setReloadCount((count) => count + 1)}
      onLoadMore={() => void loadMore()}
    />
  );
}

function messageForError(cause: unknown): string {
  if (cause instanceof ContentApiError && cause.status === 401) {
    return 'Your session has expired. Sign in again to continue.';
  }
  if (cause instanceof Error) return cause.message;
  return 'The request could not be completed. Try again.';
}
