import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AppShell } from './shell.js';

export const appRouter = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
  },
]);

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing application root');
}

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={appRouter} />
  </StrictMode>,
);
