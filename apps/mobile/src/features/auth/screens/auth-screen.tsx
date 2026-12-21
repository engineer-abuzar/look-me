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
import { useAuthSession } from '../hooks/use-auth-session';

export function AuthScreen(): React.JSX.Element {
  const {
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
  } = useAuthSession();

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
