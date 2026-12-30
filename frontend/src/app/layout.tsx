import type { Metadata } from 'next';
import './globals.css';
import { QueryProvider } from '@/providers/query-provider';
import { AuthProvider } from '@/providers/auth-provider';
import { ThemeProvider } from '@/providers/theme-provider';
import { SocketProvider } from '@/providers/socket-provider';

export const metadata: Metadata = {
  title: 'Kollab',
  description: 'Real-Time Collaborative Workspace',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <ThemeProvider><QueryProvider><AuthProvider><SocketProvider>{children}</SocketProvider></AuthProvider></QueryProvider></ThemeProvider>
      </body>
    </html>
  );
}
