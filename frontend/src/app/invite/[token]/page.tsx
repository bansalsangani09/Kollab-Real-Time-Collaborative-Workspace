'use client';
import Link from 'next/link';
import { useAuth } from '@/hooks/use-auth';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
export default function InvitePage() {
  const token = String(useParams().token);
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="card w-full max-w-md text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-lg bg-primary text-xl font-bold text-primary-foreground">
          K
        </div>
        <h1 className="mt-5 text-2xl font-bold">Join a Kollab workspace</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Accept this invitation with your authenticated Kollab account.
        </p>
        {message && <p className="mt-4 text-sm text-destructive">{message}</p>}
        {!authLoading && !user && (
          <Link
            href={`/login?next=${encodeURIComponent('/invite/' + token)}`}
            className="btn-primary mt-6"
          >
            Sign in to accept
          </Link>
        )}
        {user && (
          <button
            className="btn-primary mt-6 w-full justify-center"
            disabled={loading}
            onClick={async () => {
              setLoading(true);
              try {
                const result = token.startsWith('account-')
                  ? await api.post(`/invitations/${token.slice(8)}/accept`)
                  : await api.post('/invitations/accept', { token });
                router.replace(
                  `/dashboard/workspaces/${result.data.workspaceId}`,
                );
              } catch (e: any) {
                setMessage(
                  e?.response?.data?.message ?? 'Unable to accept invitation.',
                );
              } finally {
                setLoading(false);
              }
            }}
          >
            Accept invitation
          </button>
        )}
      </div>
    </main>
  );
}
