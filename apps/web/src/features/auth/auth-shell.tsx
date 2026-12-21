import { useLocation, useNavigate } from 'react-router';
import { AuthShellView } from './auth-shell-view.js';
import { useBrowserSession } from './hooks/use-browser-session.js';
import { CreatorOnboardingScreen } from '../creator-onboarding/creator-onboarding-screen.js';
import './auth-shell.css';

interface AuthShellProps {
  creatorOnboarding?: boolean;
}

export function AuthShell({ creatorOnboarding = false }: AuthShellProps): React.JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const session = useBrowserSession();
  const isRegister = location.pathname === '/register';
  const isAccount = location.pathname === '/account';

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
    if (authenticated) await navigate('/account');
  }

  async function signOut(): Promise<void> {
    if (await session.signOut()) await navigate('/login');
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
