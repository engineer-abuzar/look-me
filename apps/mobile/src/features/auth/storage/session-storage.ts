import * as SecureStore from 'expo-secure-store';
import { AuthResponse } from '@creator/api-types';
import type { AuthResponse as AuthResponseType } from '@creator/api-types';

const storageKey = 'creator-auth-session-v1';

export async function readSession(): Promise<AuthResponseType | null> {
  const stored = await SecureStore.getItemAsync(storageKey);
  return stored ? AuthResponse.parse(JSON.parse(stored)) : null;
}

export function writeSession(session: AuthResponseType): Promise<void> {
  return SecureStore.setItemAsync(storageKey, JSON.stringify(session));
}

export function clearSession(): Promise<void> {
  return SecureStore.deleteItemAsync(storageKey);
}
