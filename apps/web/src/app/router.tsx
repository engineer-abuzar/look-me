import { createBrowserRouter } from 'react-router';
import { AuthShell } from '../features/auth/auth-shell.js';

export const appRouter = createBrowserRouter([
  {
    path: '/creator/onboarding',
    element: <AuthShell creatorOnboarding />,
  },
  {
    path: '*',
    element: <AuthShell />,
  },
]);
