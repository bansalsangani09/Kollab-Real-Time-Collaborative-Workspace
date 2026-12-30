'use client';
import Image from 'next/image';
import { useSocket } from '@/hooks/use-socket';
import type { WorkspaceMember } from '@/types/workspace';

export function MemberAvatar({
  member,
  workspaceId,
}: {
  member: { id: string; name: string; avatarUrl?: string | null };
  workspaceId: string;
}) {
  const { presence } = useSocket();
  const online = presence[workspaceId]?.includes(member.id);
  const label = `${member.name} (${online ? 'online' : 'offline'})`;
  return (
    <span
      className="relative inline-grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
      title={label}
      aria-label={label}
    >
      {member.avatarUrl ? (
        <Image
          unoptimized
          width={32}
          height={32}
          src={member.avatarUrl}
          alt=""
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        member.name.charAt(0).toUpperCase()
      )}
      <span
        className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-background ${online ? 'bg-emerald-500' : 'bg-slate-400'}`}
      />
    </span>
  );
}

export function OnlineMembers({
  members,
  workspaceId,
}: {
  members: WorkspaceMember[];
  workspaceId: string;
}) {
  const { presence } = useSocket();
  const online = members.filter(({ user }) =>
    presence[workspaceId]?.includes(user.id),
  );
  return (
    <div
      className="flex items-center gap-2"
      aria-label="Online workspace members"
    >
      <div className="flex -space-x-1">
        {online.slice(0, 6).map(({ user }) => (
          <MemberAvatar key={user.id} member={user} workspaceId={workspaceId} />
        ))}
      </div>
      <span className="text-xs text-muted-foreground">
        {online.length} online
      </span>
    </div>
  );
}
