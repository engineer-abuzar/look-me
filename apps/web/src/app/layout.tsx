import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../features/auth/auth-shell.css';
import '../features/creator-onboarding/creator-onboarding.css';
import '../features/content-library/content-library.css';

export const metadata: Metadata = {
  title: 'Creator Membership Platform',
  description: 'Creator membership account and onboarding',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
