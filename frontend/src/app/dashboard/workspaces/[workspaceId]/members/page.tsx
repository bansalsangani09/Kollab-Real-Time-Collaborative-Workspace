'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import {
  useMembers,
  useInvitations,
  useWorkspace,
  useWorkspaceMutation,
} from '@/hooks/use-workspaces';
import {
  MemberAvatar,
  OnlineMembers,
} from '@/components/workspaces/member-avatar';

export default function MembersPage() {
  const id = String(useParams().workspaceId);
  const router = useRouter();
  const { user } = useAuth();
  const { data: workspace } = useWorkspace(id);
  const membersQuery = useMembers(id);
  const members = membersQuery.data ?? [];
  useEffect(() => {
    const reveal = () => {
      const id = window.location.hash.slice(1);
      if (id.startsWith('member-'))
        document.getElementById(id)?.scrollIntoView({ block: 'center' });
    };
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, [membersQuery.data]);
  const admin = workspace?.currentUserRole === 'ADMIN';
  const invitations = useInvitations(id, admin);
  const { invite, revoke, role, removeMember, leave } =
    useWorkspaceMutation(id);
  const [email, setEmail] = useState('');
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const busy = [invite, revoke, role, removeMember, leave].some(
    (mutation) => mutation.isPending,
  );
  const error = [invite, revoke, role, removeMember, leave].find(
    (mutation) => mutation.isError,
  )?.error;

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-3xl font-bold">Team members</h1>
      <div className="mt-2">
        <OnlineMembers members={members} workspaceId={id} />
      </div>
      {error && (
        <p className="mt-3 text-destructive" role="alert">
          {error.message}
        </p>
      )}
      {admin && (
        <form
          className="card mt-6"
          onSubmit={(event) => {
            event.preventDefault();
            setLink('');
            setCopied(false);
            invite.mutate(email.trim(), {
              onSuccess: ({ data }) => {
                setEmail('');
                setLink(`${window.location.origin}/invite/${data.token}`);
              },
            });
          }}
        >
          <h2 className="font-semibold">Invite a member</h2>
          <div className="mt-4 flex gap-2">
            <input
              aria-label="Email"
              className="input"
              type="email"
              placeholder="member@company.com"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <button disabled={busy} className="btn-primary">
              Invite
            </button>
          </div>
          {link && (
            <div className="mt-4 flex gap-2">
              <input
                className="input"
                value={link}
                aria-label="Invitation link"
                readOnly
                onFocus={(event) => event.target.select()}
              />
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(link)
                    .then(() => setCopied(true))
                    .catch(() => setCopied(false));
                }}
              >
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
          )}
        </form>
      )}
      <div className="card mt-6">
        <h2 className="font-semibold">Members</h2>
        {membersQuery.isPending && <p>Loading members...</p>}
        {membersQuery.isError && (
          <button onClick={() => void membersQuery.refetch()}>
            Could not load members. Retry
          </button>
        )}
        <ul className="mt-3 divide-y">
          {members.map((member) => (
            <li
              id={`member-${member.user.id}`}
              key={member.id}
              className="flex flex-wrap items-center gap-3 rounded py-3 target:bg-primary/10"
            >
              <MemberAvatar member={member.user} workspaceId={id} />
              <div className="flex-1">
                <p className="font-medium">{member.user.name}</p>
                <p className="text-sm text-muted-foreground">
                  {member.user.email}
                </p>
              </div>
              {admin ? (
                <>
                  <select
                    className="input w-auto"
                    aria-label={`Role for ${member.user.name}`}
                    disabled={busy}
                    value={member.role}
                    onChange={(event) =>
                      role.mutate({
                        memberId: member.id,
                        role: event.target.value as 'ADMIN' | 'MEMBER',
                      })
                    }
                  >
                    <option value="ADMIN">Admin</option>
                    <option value="MEMBER">Member</option>
                  </select>
                  {member.user.id !== user?.id && (
                    <button
                      className="btn-ghost text-destructive"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Remove ${member.user.name} from the workspace?`,
                          )
                        )
                          removeMember.mutate(member.id);
                      }}
                    >
                      Remove
                    </button>
                  )}
                </>
              ) : (
                <span className="text-sm">{member.role}</span>
              )}
            </li>
          ))}
        </ul>
      </div>
      {admin && (
        <div className="card mt-6">
          <h2 className="font-semibold">Invitations</h2>
          {invitations.isError && (
            <button onClick={() => void invitations.refetch()}>
              Could not load invitations. Retry
            </button>
          )}
          <ul className="mt-3 divide-y">
            {invitations.data?.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-3 py-3 text-sm"
              >
                <span className="flex-1">{item.email}</span>
                <span>{item.status}</span>
                {item.status === 'PENDING' && (
                  <button
                    className="btn-ghost text-destructive"
                    disabled={busy}
                    onClick={() => revoke.mutate(item.id)}
                  >
                    Revoke
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {workspace && (
        <button
          className="btn-ghost mt-6 text-destructive"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Leave ${workspace.name}?`))
              leave.mutate(undefined, {
                onSuccess: () => router.replace('/dashboard/workspaces'),
              });
          }}
        >
          Leave workspace
        </button>
      )}
    </div>
  );
}
