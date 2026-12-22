'use client';

import { useRouter } from 'next/navigation';
import { AuthShellView } from './auth-shell-view';
import { useBrowserSession } from './hooks/use-browser-session';
import { CreatorOnboardingScreen } from '../creator-onboarding/creator-onboarding-screen';
import { ContentLibraryScreen } from '../content-library/content-library-screen';

interface AuthShellProps {
  creatorOnboarding?: boolean;
  creatorContentLibrary?: boolean;
  mode?: 'auth' | 'register' | 'account';
}

export function AuthShell({
  creatorOnboarding = false,
  creatorContentLibrary = false,
  mode = 'auth',
}: AuthShellProps): React.JSX.Element {
  const router = useRouter();
  const session = useBrowserSession();
  const isRegister = mode === 'register';
  const isAccount = mode === 'account';

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const authenticated = await session.authenticate({
      registerMode: isRegister,
      adultConfirmed: form.get('adultConfirmed') === 'on',
      email: formString(form, 'email'),
      displayName: isRegister ? formString(form, 'displayName') : '',
      password: formString(form, 'password'),
    });
    if (authenticated) router.push('/account');
  }

  async function signOut(): Promise<void> {
    if (await session.signOut()) router.push('/login');
  }

  if (creatorOnboarding) {
    return (
      <CreatorOnboardingScreen
        sessionState={session.state}
        accessToken={session.session?.accessToken ?? null}
        sessionError={session.error}
        busy={session.busy}
        onSignOut={() => void signOut()}
      />
    );
  }

  if (creatorContentLibrary) {
    return (
      <ContentLibraryScreen
        sessionState={session.state}
        accessToken={session.session?.accessToken ?? null}
        sessionError={session.error}
        busy={session.busy}
        onSignOut={() => void signOut()}
      />
    );
  }

  return (
    <AuthShellView
      state={session.state}
      session={session.session}
      error={session.error}
      busy={session.busy}
      isRegister={isRegister}
      isAccount={isAccount}
      onSubmit={(event) => void submit(event)}
      onSignOut={() => void signOut()}
    />
  );
}

function formString(form: FormData, name: string): string {
  const value = form.get(name);
  if (typeof value !== 'string') throw new Error('A required form field is missing');
  return value;
}
