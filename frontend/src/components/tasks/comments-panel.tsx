'use client';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/use-auth';
import { useSocket } from '@/hooks/use-socket';
import type { WorkspaceMember } from '@/types/workspace';

type Comment = {
  id: string;
  content: string;
  mentionIds: string[];
  createdAt: string;
  author: { id: string; name: string };
};

export function CommentsPanel({
  workspaceId,
  taskId,
  members,
  admin,
}: {
  workspaceId: string;
  taskId: string;
  members: WorkspaceMember[];
  admin: boolean;
}) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [content, setContent] = useState('');
  const [caret, setCaret] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = `/workspaces/${workspaceId}/tasks/${taskId}/comments`;
  const query = useQuery({
    queryKey: ['comments', workspaceId, taskId, page],
    queryFn: async ({ signal }) =>
      (
        await api.get<{ items: Comment[]; totalPages: number }>(path, {
          params: { page },
          signal,
        })
      ).data,
  });
  useEffect(() => {
    if (!socket) return;
    const reload = () =>
      void client.invalidateQueries({
        queryKey: ['comments', workspaceId, taskId],
      });
    const sync = (event: { workspaceId: string; taskId: string }) => {
      if (event.workspaceId === workspaceId && event.taskId === taskId)
        reload();
    };
    const events = ['comment:created', 'comment:updated', 'comment:deleted'];
    events.forEach((event) => socket.on(event, sync));
    socket.on('connection:ready', reload);
    return () => {
      events.forEach((event) => socket.off(event, sync));
      socket.off('connection:ready', reload);
    };
  }, [socket, client, workspaceId, taskId]);

  const active = content.slice(0, caret).match(/(?:^|\s)@([^\s@]*)$/);
  const suggestions = active
    ? members
        .filter(
          ({ user }) =>
            user.name.toLowerCase().includes(active[1].toLowerCase()) ||
            user.email.toLowerCase().includes(active[1].toLowerCase()),
        )
        .slice(0, 6)
    : [];
  const reset = () => {
    setEditing(null);
    setContent('');
    setIds([]);
  };
  const change = async (action: () => Promise<unknown>, clear: boolean) => {
    setBusy(true);
    setError('');
    try {
      await action();
      if (clear) reset();
      await client.invalidateQueries({
        queryKey: ['comments', workspaceId, taskId],
      });
    } catch {
      setError('Could not save the comment change. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 border-t pt-5">
      <h3 className="font-semibold">Comments</h3>
      {query.isPending && <p>Loading comments...</p>}
      {query.isError && (
        <button onClick={() => void query.refetch()}>
          Could not load comments. Retry
        </button>
      )}
      {query.data?.items.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No comments on this page.
        </p>
      )}
      <div className="mt-4 space-y-3">
        {query.data?.items.map((comment) => {
          const own = user?.id === comment.author.id;
          return (
            <article key={comment.id} className="rounded-lg bg-muted/50 p-3">
              <span className="text-sm font-medium">{comment.author.name}</span>{' '}
              <time className="text-xs text-muted-foreground">
                {new Date(comment.createdAt).toLocaleString()}
              </time>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                {comment.content}
              </p>
              <div className="mt-2 flex gap-3 text-xs">
                {own && (
                  <button
                    disabled={busy}
                    className="text-primary"
                    onClick={() => {
                      setEditing(comment.id);
                      setContent(comment.content);
                      setIds(comment.mentionIds);
                    }}
                  >
                    Edit
                  </button>
                )}
                {(own || admin) && (
                  <button
                    disabled={busy}
                    className="text-destructive"
                    onClick={() =>
                      void change(
                        () => api.delete(`${path}/${comment.id}`),
                        editing === comment.id,
                      )
                    }
                  >
                    Delete
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <div className="mt-3 flex gap-3 text-sm">
        {page > 1 && (
          <button onClick={() => setPage(page - 1)}>Previous comments</button>
        )}
        {page < (query.data?.totalPages ?? 0) && (
          <button onClick={() => setPage(page + 1)}>More comments</button>
        )}
      </div>
      <form
        className="mt-4"
        onSubmit={(event) => {
          event.preventDefault();
          const payload = {
            content,
            mentionIds: ids.filter((id) =>
              members.some(
                ({ user }) =>
                  user.id === id && content.includes(`@${user.name}`),
              ),
            ),
          };
          void change(async () => {
            if (editing) await api.patch(`${path}/${editing}`, payload);
            else {
              await api.post(path, payload);
              setPage(1);
            }
          }, true);
        }}
      >
        <textarea
          aria-label="Comment"
          className="input min-h-20"
          maxLength={5000}
          value={content}
          ref={input}
          onChange={(event) => {
            setContent(event.target.value);
            setCaret(event.target.selectionStart);
          }}
          onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
          placeholder="Write a comment. Mention members with @"
        />
        {!!suggestions.length && (
          <ul className="mt-1 rounded border p-1">
            {suggestions.map(({ user: member }) => (
              <li key={member.id}>
                <button
                  type="button"
                  className="btn-ghost w-full justify-start"
                  onClick={() => {
                    const start = caret - active![1].length - 1;
                    const text = `@${member.name} `;
                    const end =
                      caret +
                      (content.slice(caret).match(/^[^\s@]*/)?.[0].length ?? 0);
                    setContent(
                      content.slice(0, start) + text + content.slice(end),
                    );
                    setIds(Array.from(new Set([...ids, member.id])));
                    setCaret(start + text.length);
                    requestAnimationFrame(() => {
                      input.current?.focus();
                      input.current?.setSelectionRange(
                        start + text.length,
                        start + text.length,
                      );
                    });
                  }}
                >
                  {member.name} ({member.email})
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <button className="btn-primary mt-2" disabled={busy || !content.trim()}>
          {editing ? 'Update comment' : 'Comment'}
        </button>
        {editing && (
          <button type="button" className="btn-ghost ml-2" onClick={reset}>
            Cancel edit
          </button>
        )}
      </form>
    </section>
  );
}
