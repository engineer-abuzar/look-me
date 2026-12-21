import { createBrowserRouter } from 'react-router';
import { AuthShell } from '../features/auth/auth-shell.js';

export const appRouter = createBrowserRouter([
  {
    path: '*',
    element: <AuthShell />,
  },
]);
