import { useEffect, useState } from 'react';
import type { CreatorApplicationRequest, CreatorApplicationResponse } from '@creator/api-types';
import {
  CreatorApiError,
  getCreatorApplication,
  submitCreatorApplication,
} from './api/creator-api.js';
import { CreatorOnboardingView } from './creator-onboarding-view.js';
import './creator-onboarding.css';

type SessionState = 'checking' | 'anonymous' | 'authenticated';
type ApplicationState = 'loading' | 'empty' | 'loaded' | 'error';

interface CreatorOnboardingScreenProps {
  sessionState: SessionState;
  accessToken: string | null;
  sessionError: string;
  busy: boolean;
  onSignOut: () => void;
}

export function CreatorOnboardingScreen({
  sessionState,
  accessToken,
  sessionError,
  busy,
  onSignOut,
}: CreatorOnboardingScreenProps): React.JSX.Element {
  const [applicationState, setApplicationState] = useState<ApplicationState>('loading');
  const [application, setApplication] = useState<CreatorApplicationResponse | null>(null);
  const [error, setError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (sessionState !== 'authenticated' || !accessToken) return;
    let active = true;
    setApplicationState('loading');
    setError('');
    setSessionExpired(false);

    void getCreatorApplication(accessToken)
      .then((result) => {
        if (!active) return;
        setApplication(result);
        setApplicationState('loaded');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof CreatorApiError && cause.status === 404) {
          setApplication(null);
          setApplicationState('empty');
          return;
        }
        setSessionExpired(cause instanceof CreatorApiError && cause.status === 401);
        setError(messageForError(cause));
        setApplicationState('error');
      });

    return () => {
      active = false;
    };
  }, [accessToken, reloadCount, sessionState]);

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!accessToken) return;

    const form = new FormData(event.currentTarget);
    const input: CreatorApplicationRequest = {
      handle: formString(form, 'handle'),
      bio: formString(form, 'bio'),
      about: formString(form, 'about'),
      categories: formString(form, 'categories')
        .split(',')
        .map((category) => category.trim())
        .filter(Boolean),
    };

    setError('');
    setSessionExpired(false);
    setSubmitting(true);
    try {
      const result = await submitCreatorApplication(accessToken, input);
      setApplication(result);
      setApplicationState('loaded');
    } catch (cause) {
      setSessionExpired(cause instanceof CreatorApiError && cause.status === 401);
      setError(messageForError(cause));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <CreatorOnboardingView
      sessionState={sessionState}
      applicationState={applicationState}
      application={application}
      error={error || sessionError}
      sessionExpired={sessionExpired}
      submitting={submitting}
      busy={busy}
      onSignOut={onSignOut}
      onRetry={() => setReloadCount((count) => count + 1)}
      onSubmit={(event) => void submit(event)}
    />
  );
}

function formString(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

function messageForError(cause: unknown): string {
  if (cause instanceof CreatorApiError && cause.status === 401) {
    return 'Your session has expired. Sign in again to continue.';
  }
  if (cause instanceof Error) return cause.message;
  return 'The request could not be completed. Try again.';
}
