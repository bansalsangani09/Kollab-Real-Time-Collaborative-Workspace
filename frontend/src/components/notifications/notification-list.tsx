'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/use-auth';

type Notification = {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  href?: string | null;
};

export function NotificationBell() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ['notifications', 'count', user?.id],
    queryFn: async () =>
      (await api.get<{ count: number }>('/notifications/unread-count')).data,
    enabled: !!user,
  });
  const [open, setOpen] = useState(false);
  const count = data?.count ?? 0;
  return (
    <div className="relative">
      <button
        className="btn-ghost relative p-2"
        aria-label={`Notifications, ${count} unread`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Bell size={18} />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-[10px] text-primary-foreground">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {open && (
        <div className="card absolute right-0 z-20 mt-2 w-72 sm:w-96">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="font-semibold">Notifications</h2>
            <Link
              className="text-sm text-primary"
              href="/dashboard/notifications"
              onClick={() => setOpen(false)}
            >
              View all
            </Link>
          </div>
          <div className="max-h-[65vh] overflow-y-auto">
            <NotificationList compact onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

export function NotificationList({
  compact = false,
  onNavigate,
}: {
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const [page, setPage] = useState(1);
  const { user } = useAuth();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['notifications', 'list', user?.id, page],
    queryFn: async () =>
      (
        await api.get<{ items: Notification[]; totalPages: number }>(
          '/notifications',
          { params: { page } },
        )
      ).data,
    enabled: !!user,
  });
  const change = useMutation({
    mutationFn: ({
      action,
      id,
    }: {
      action: 'read' | 'all' | 'delete';
      id?: string;
    }) =>
      action === 'delete'
        ? api.delete(`/notifications/${id}`)
        : api.patch(
            action === 'all'
              ? '/notifications/read-all'
              : `/notifications/${id}/read`,
          ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const items = query.data?.items ?? [];
  return (
    <>
      {query.isPending && <p>Loading notifications...</p>}
      {query.isError && (
        <button onClick={() => void query.refetch()}>
          Could not load notifications. Retry
        </button>
      )}
      {change.isError && (
        <p role="alert" className="text-destructive">
          Could not update notifications.
        </p>
      )}
      {items.length > 0 && (
        <button
          className="btn-ghost text-sm"
          disabled={change.isPending}
          onClick={() => change.mutate({ action: 'all' })}
        >
          Mark all read
        </button>
      )}
      {query.isSuccess && !items.length && (
        <p className="py-4 text-sm text-muted-foreground">
          No notifications on this page.
        </p>
      )}
      <ul className="divide-y">
        {items.slice(0, compact ? 6 : items.length).map((item) => (
          <li key={item.id} className="py-3">
            {item.href ? (
              <Link
                className={
                  item.isRead
                    ? 'text-muted-foreground'
                    : 'font-semibold text-primary'
                }
                href={item.href}
                onClick={() => {
                  if (!item.isRead)
                    change.mutate({ action: 'read', id: item.id });
                  onNavigate?.();
                }}
              >
                {item.title}
              </Link>
            ) : (
              <p
                className={
                  item.isRead ? 'text-muted-foreground' : 'font-semibold'
                }
              >
                {item.title}
              </p>
            )}
            <p className="text-sm">{item.message}</p>
            <time className="text-xs text-muted-foreground">
              {new Date(item.createdAt).toLocaleString()}
            </time>
            <div className="mt-1 flex gap-3 text-xs">
              {!item.isRead && (
                <button
                  onClick={() => change.mutate({ action: 'read', id: item.id })}
                >
                  Mark read
                </button>
              )}
              <button
                onClick={() => change.mutate({ action: 'delete', id: item.id })}
              >
                Dismiss
              </button>
            </div>
          </li>
        ))}
      </ul>
      {!compact && (
        <div className="mt-3 flex gap-3 text-sm">
          {page > 1 && (
            <button onClick={() => setPage(page - 1)}>Previous</button>
          )}
          {page < (query.data?.totalPages ?? 0) && (
            <button onClick={() => setPage(page + 1)}>Next</button>
          )}
        </div>
      )}
    </>
  );
}
