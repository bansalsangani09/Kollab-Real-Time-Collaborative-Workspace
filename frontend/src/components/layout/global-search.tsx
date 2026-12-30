'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api } from '@/lib/api';

type Workspace = { id: string; name: string };
type Results = {
  workspaces: Workspace[];
  tasks: { id: string; title: string; workspace: Workspace }[];
  members: {
    id: string;
    user: { id: string; name: string; email: string };
    workspace: Workspace;
  }[];
};

function path(id: string) {
  return `/dashboard/workspaces/${id}`;
}

export function GlobalSearch() {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(input.trim());
      setActive(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [input]);
  const query = useQuery({
    queryKey: ['global-search', term],
    queryFn: async ({ signal }) =>
      (await api.get<Results>('/search', { params: { q: term }, signal })).data,
    enabled: open && !!term,
    staleTime: 0,
  });
  const data = term === input.trim() ? query.data : undefined;
  const results = data
    ? [
        ...data.workspaces.map((item) => ({
          label: item.name,
          context: 'Workspace',
          href: path(item.id),
        })),
        ...data.tasks.map((item) => ({
          label: item.title,
          context: `Task · ${item.workspace.name}`,
          href: `${path(item.workspace.id)}/board?task=${item.id}`,
        })),
        ...data.members.map((item) => ({
          label: item.user.name,
          context: `Member · ${item.workspace.name}`,
          href: `${path(item.workspace.id)}/members#member-${item.user.id}`,
        })),
      ]
    : [];
  const navigate = (href: string) => {
    setOpen(false);
    setInput('');
    router.push(href);
  };
  return (
    <>
      <button
        className="btn-ghost p-2"
        aria-label="Search (Ctrl+K)"
        onClick={() => setOpen(true)}
      >
        <Search size={18} />
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        className="card w-[calc(100%-2rem)] max-w-xl text-foreground backdrop:bg-black/50"
      >
        <div className="flex gap-2">
          <input
            autoFocus
            className="input"
            aria-label="Search workspaces, tasks and members"
            placeholder="Search workspaces, tasks, members..."
            value={input}
            maxLength={100}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (!results.length) return;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setActive(
                  (index) =>
                    (index +
                      (event.key === 'ArrowDown' ? 1 : results.length - 1)) %
                    results.length,
                );
              }
              if (event.key === 'Enter' && results[active])
                navigate(results[active].href);
            }}
          />
          <button className="btn-ghost" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
        {input.trim() &&
          (!data && !query.isError ? (
            <p className="p-3 text-sm">Searching...</p>
          ) : query.isError ? (
            <button className="btn-ghost" onClick={() => void query.refetch()}>
              Search failed. Retry
            </button>
          ) : (
            !results.length && (
              <p className="p-3 text-sm">No matching results.</p>
            )
          ))}
        <ul className="mt-2 max-h-80 overflow-y-auto">
          {results.map((result, index) => (
            <li key={result.href}>
              <button
                type="button"
                className={`w-full rounded p-2 text-left ${index === active ? 'bg-muted' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => navigate(result.href)}
              >
                {result.label}
                <span className="ml-2 text-xs text-muted-foreground">
                  {result.context}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
