import { useEffect, useState } from 'react';
import { AdminApiError, currentAdmin, loginAdmin, logoutAdmin } from '../api/admin-auth-client';
import type { AdminAuthSessionResponse, AdminLoginRequest } from '@creator/api-types';

type AdminSessionState = 'checking' | 'anonymous' | 'authenticated';

export function useAdminSession() {
  const [state, setState] = useState<AdminSessionState>('checking');
  const [session, setSession] = useState<AdminAuthSessionResponse | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void currentAdmin()
      .then((result) => {
        if (active) {
          setSession(result);
          setState('authenticated');
        }
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (!(cause instanceof AdminApiError) || cause.status !== 401) {
          setError(cause instanceof Error ? cause.message : 'Could not check the admin session');
        }
        setState('anonymous');
      });
    return () => {
      active = false;
    };
  }, []);

  async function authenticate(input: AdminLoginRequest): Promise<boolean> {
    setError('');
    setBusy(true);
    try {
      const next = await loginAdmin(input);
      setSession(next);
      setState('authenticated');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Administrator sign-in failed');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function signOut(): Promise<boolean> {
    setError('');
    setBusy(true);
    try {
      await logoutAdmin();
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
