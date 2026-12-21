import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { AuthResponse, AuthUser, ProblemDetails } from '@creator/api-types';
import type {
  AuthResponse as AuthResponseType,
  AuthUser as AuthUserType,
} from '@creator/api-types';

const storageKey = 'creator-auth-session-v1';
const expoEnv = process.env as unknown as Record<string, string | undefined>;
const apiBase = expoEnv.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/v1';

export default function AppIndex(): React.JSX.Element {
  const [registerMode, setRegisterMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [user, setUser] = useState<AuthUserType | null>(null);
  const [session, setSession] = useState<AuthResponseType | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const restore = async (): Promise<void> => {
      const stored = await SecureStore.getItemAsync(storageKey);
      if (!stored) {
        if (active) setLoading(false);
        return;
      }
      try {
        const saved = AuthResponse.parse(JSON.parse(stored));
        let restoredSession = saved;
        let accessToken = saved.accessToken;
        let current: AuthUserType;
        try {
          current = await getUser(accessToken);
        } catch {
          const rotated = await postAuth('/auth/refresh', { refreshToken: saved.refreshToken });
          restoredSession = rotated;
          accessToken = rotated.accessToken;
          current = rotated.user;
          await SecureStore.setItemAsync(storageKey, JSON.stringify(rotated));
          if (active) setSession(rotated);
        }
        if (active) {
          setSession(restoredSession);
          setUser(current);
        }
      } catch (cause) {
        if (cause instanceof ApiError && cause.status < 500) {
          await SecureStore.deleteItemAsync(storageKey);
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
        ? await postAuth('/auth/register', { email, displayName, password, adultConfirmed })
        : await postAuth('/auth/login', { email, password });
      await SecureStore.setItemAsync(storageKey, JSON.stringify(tokens));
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
      if (session) {
        const response = await fetch(`${apiBase}/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        });
        if (!response.ok) throw await responseError(response);
      }
      await SecureStore.deleteItemAsync(storageKey);
      setSession(null);
      setUser(null);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (loading)
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#27685d" />
      </SafeAreaView>
    );
  if (user) {
    return (
      <SafeAreaView style={styles.page}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>YOUR ACCOUNT</Text>
          <Text style={styles.title}>Welcome, {user.displayName}</Text>
          <Text style={styles.muted}>{user.email}</Text>
          <Text style={styles.body}>Your account session is active.</Text>
          {!!error && (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          )}
          <Pressable style={styles.button} disabled={busy} onPress={() => void signOut()}>
            <Text style={styles.buttonText}>{busy ? 'Please wait…' : 'Sign out'}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>YOUR CREATOR MEMBERSHIP ACCOUNT</Text>
        <Text style={styles.title}>{registerMode ? 'Create your account' : 'Welcome back'}</Text>
        <Text style={styles.muted}>
          {registerMode
            ? 'One account for your visitor and creator activity.'
            : 'Sign in to continue to your account.'}
        </Text>
        {registerMode && (
          <TextInput
            style={styles.input}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Display name"
            autoComplete="name"
            maxLength={80}
          />
        )}
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder="Email"
          autoComplete="email"
          keyboardType="email-address"
          autoCapitalize="none"
          maxLength={254}
        />
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          secureTextEntry
          autoComplete={registerMode ? 'new-password' : 'current-password'}
          maxLength={128}
        />
        {registerMode && (
          <View style={styles.ageRow}>
            <Switch
              value={adultConfirmed}
              onValueChange={setAdultConfirmed}
              trackColor={{ true: '#27685d' }}
            />
            <Text style={styles.body}>I confirm I am 18 years of age or older.</Text>
          </View>
        )}
        {!!error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}
        <Pressable
          style={[styles.button, busy && styles.disabled]}
          disabled={busy}
          onPress={() => void submit()}
        >
          <Text style={styles.buttonText}>
            {busy ? 'Please wait…' : registerMode ? 'Create account' : 'Sign in'}
          </Text>
        </Pressable>
        <Pressable
          style={styles.switch}
          onPress={() => {
            setError('');
            setRegisterMode(!registerMode);
          }}
        >
          <Text style={styles.link}>
            {registerMode ? 'Already have an account? Sign in' : 'New here? Create an account'}
          </Text>
        </Pressable>
        {registerMode && (
          <Text style={styles.legal}>
            Age confirmation is a self-declaration, not identity or age verification.
          </Text>
        )}
      </View>
    </SafeAreaView>
  );
}

async function getUser(accessToken: string): Promise<AuthUserType> {
  const response = await fetch(`${apiBase}/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw await responseError(response);
  return AuthUser.parse(await response.json());
}

async function postAuth(path: string, body: unknown): Promise<AuthResponseType> {
  const response = await fetch(`${apiBase}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await responseError(response);
  return AuthResponse.parse(await response.json());
}

async function responseError(response: Response): Promise<Error> {
  const details = ProblemDetails.safeParse(await response.json().catch(() => undefined));
  return new ApiError(
    response.status,
    details.success
      ? (details.data.detail ?? details.data.title)
      : 'The request could not be completed',
  );
}

class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f4f6f3', justifyContent: 'center', padding: 20 },
  center: { flex: 1, backgroundColor: '#f4f6f3', alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: '#fff',
    borderColor: '#e1e7e3',
    borderWidth: 1,
    borderRadius: 18,
    padding: 26,
    gap: 15,
  },
  eyebrow: { color: '#327b6d', fontSize: 11, fontWeight: '700', letterSpacing: 1.3 },
  title: { color: '#192321', fontSize: 30, fontWeight: '700' },
  muted: { color: '#62706a', lineHeight: 21 },
  body: { color: '#34423c', lineHeight: 20, flexShrink: 1 },
  input: { borderColor: '#cbd5d0', borderWidth: 1, borderRadius: 9, padding: 13, color: '#192321' },
  ageRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: { backgroundColor: '#27685d', borderRadius: 9, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontWeight: '700' },
  switch: { alignItems: 'center', padding: 8 },
  link: { color: '#27685d', fontWeight: '600' },
  error: { color: '#8b2e2e', backgroundColor: '#fff0ef', padding: 10, borderRadius: 8 },
  legal: { color: '#79847e', fontSize: 11, lineHeight: 16 },
});
