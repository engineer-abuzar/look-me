import { useEffect, useState } from 'react';
import {
  ApiError,
  currentUser,
  login,
  logout,
  readSession,
  refresh,
  register,
  writeSession,
} from '../api/auth-client.js';
import type { BrowserSession } from '../api/auth-client.js';

type SessionState = 'checking' | 'anonymous' | 'authenticated';

export function useBrowserSession() {
  const [state, setState] = useState<SessionState>('checking');
  const [session, setSession] = useState<BrowserSession | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const restore = async (): Promise<void> => {
      const saved = readSession();
      if (!saved) {
        if (active) setState('anonymous');
        return;
      }
      try {
        await currentUser(saved.accessToken);
        if (active) {
          setSession(saved);
          setState('authenticated');
        }
      } catch (cause) {
        if (!(cause instanceof ApiError) || cause.status !== 401) {
          if (active) {
            setError(
              'Your saved session could not be checked. Check the connection and try again.',
            );
            setState('anonymous');
          }
          return;
        }
        try {
          const rotated = await refresh(saved.refreshToken);
          await currentUser(rotated.accessToken);
          writeSession(rotated);
          if (active) {
            setSession(rotated);
            setState('authenticated');
          }
        } catch (refreshError) {
          const rejected =
            refreshError instanceof ApiError &&
            (refreshError.status === 401 || refreshError.status === 403);
          if (rejected) writeSession(null);
          if (active) {
            if (!rejected) {
              setError(
                'Your saved session could not be restored. Check the connection and try again.',
              );
            }
            setState('anonymous');
          }
        }
      }
    };
    void restore();
    return () => {
      active = false;
    };
  }, []);

  async function authenticate(input: {
    registerMode: boolean;
    adultConfirmed: boolean;
    email: string;
    displayName: string;
    password: string;
  }): Promise<boolean> {
    setError('');
    setBusy(true);
    try {
      if (input.registerMode && !input.adultConfirmed) {
        throw new Error('Please confirm that you are 18 years of age or older.');
      }
      const next = input.registerMode
        ? await register({
            email: input.email,
            displayName: input.displayName,
            password: input.password,
            adultConfirmed: true,
          })
        : await login({ email: input.email, password: input.password });
      writeSession(next);
      setSession(next);
      setState('authenticated');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request could not be completed');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function signOut(): Promise<boolean> {
    if (!session) return false;
    setBusy(true);
    try {
      await logout(session.refreshToken);
      writeSession(null);
      setSession(null);
      setState('anonymous');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { state, session, error, busy, authenticate, signOut };
}
