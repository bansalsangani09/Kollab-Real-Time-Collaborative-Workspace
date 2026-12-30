'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
export function RedirectIfAuthenticated({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && user) {
      const next = new URLSearchParams(window.location.search).get('next');
      router.replace(
        next && /^\/invite\/[a-zA-Z0-9-]+$/.test(next) ? next : '/dashboard',
      );
    }
  }, [loading, user, router]);
  if (!loading && user) return null;
  return <>{children}</>;
}
