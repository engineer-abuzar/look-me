import { useEffect, useState } from 'react';
import { ApiError, getUser, login, logout, refresh, register } from '../api/auth-api';
import { clearSession, readSession, writeSession } from '../storage/session-storage';
import type { AuthResponse, AuthUser } from '@creator/api-types';

export function useAuthSession() {
  const [registerMode, setRegisterMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<AuthResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const restore = async (): Promise<void> => {
      const saved = await readSession();
      if (!saved) {
        if (active) setLoading(false);
        return;
      }
      try {
        let restoredSession = saved;
        let current: AuthUser;
        try {
          current = await getUser(saved.accessToken);
        } catch {
          const rotated = await refresh(saved.refreshToken);
          restoredSession = rotated;
          current = rotated.user;
          await writeSession(rotated);
          if (active) setSession(rotated);
        }
        if (active) {
          setSession(restoredSession);
          setUser(current);
        }
      } catch (cause) {
        if (cause instanceof ApiError && cause.status < 500) {
          await clearSession();
        } else {
          setError('Your saved session could not be restored. Check the connection and try again.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void restore();
    return () => {
      active = false;
    };
  }, []);

  async function submit(): Promise<void> {
    setError('');
    setBusy(true);
    try {
      const tokens = registerMode
        ? await register({ email, displayName, password, adultConfirmed })
        : await login({ email, password });
      await writeSession(tokens);
      setSession(tokens);
      setUser(tokens.user);
      setPassword('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request could not be completed');
    } finally {
      setBusy(false);
    }
  }

  async function signOut(): Promise<void> {
    setBusy(true);
    try {
      if (session) await logout(session.refreshToken);
      await clearSession();
      setSession(null);
      setUser(null);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return {
    registerMode,
    setRegisterMode,
    loading,
    busy,
    email,
    setEmail,
    displayName,
    setDisplayName,
    password,
    setPassword,
    adultConfirmed,
    setAdultConfirmed,
    user,
    error,
    setError,
    submit,
    signOut,
  };
}
