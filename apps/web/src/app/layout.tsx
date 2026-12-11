import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '../components/app-shell';
import { readWebApiBaseUrl } from '../lib/api-base-url';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vita',
  description: 'Self-hosted personal kitchen and health platform.',
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  const config = shellConfig();
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-dvh">
        <AppShell
          apiBaseUrl={config.apiBaseUrl}
          configError={config.configError}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}

function shellConfig(): {
  apiBaseUrl: string | null;
  configError: string | null;
} {
  try {
    return { apiBaseUrl: readWebApiBaseUrl(), configError: null };
  } catch (error: unknown) {
    const message =
      error instanceof Error && error.message.trim() !== ''
        ? error.message
        : 'API base URL is not configured.';
    return { apiBaseUrl: null, configError: message };
  }
}
