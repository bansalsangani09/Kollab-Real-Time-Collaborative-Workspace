'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { useAuth } from '@/hooks/use-auth';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { loading, user } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);
  if (!user)
    return (
      <main className="p-6">
        {loading ? 'Loading your workspace...' : 'Redirecting to sign in...'}
      </main>
    );
  return <DashboardShell>{children}</DashboardShell>;
}
