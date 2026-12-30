'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useWorkspace, useWorkspaceMutation } from '@/hooks/use-workspaces';
export default function SettingsPage() {
  const id = String(useParams().workspaceId);
  const router = useRouter();
  const { data } = useWorkspace(id);
  const { update, remove } = useWorkspaceMutation(id);
  const [name, setName] = useState<string>();
  const [description, setDescription] = useState<string>();
  if (!data) return <div className="card">Loading workspace settings…</div>;
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-bold">Workspace settings</h1>
      {(update.isError || remove.isError) && (
        <p role="alert" className="text-destructive">
          Could not save the workspace change.
        </p>
      )}
      {update.isSuccess && <p role="status">Workspace saved.</p>}
      <p className="mt-2 text-muted-foreground">
        Update workspace details and access.
      </p>
      {data.currentUserRole === 'ADMIN' ? (
        <>
          <div className="card mt-8 space-y-4">
            <label className="block text-sm font-medium">
              Name
              <input
                className="input mt-2"
                value={name ?? data.name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              Description
              <textarea
                className="input mt-2 min-h-28"
                value={description ?? data.description ?? ''}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <button
              className="btn-primary"
              onClick={() =>
                update.mutate({
                  name: name ?? data.name,
                  description: description ?? data.description ?? '',
                })
              }
            >
              Save changes
            </button>
          </div>
          <div className="card mt-6 border-destructive/30">
            <h2 className="font-semibold text-destructive">Delete workspace</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              This action cannot be undone.
            </p>
            <button
              className="mt-4 rounded-lg border border-destructive px-4 py-2 text-sm text-destructive"
              onClick={() => {
                if (window.confirm('Delete this workspace?')) {
                  remove.mutate(undefined, {
                    onSuccess: () => router.replace('/dashboard/workspaces'),
                  });
                }
              }}
            >
              Delete workspace
            </button>
          </div>
        </>
      ) : (
        <div className="card mt-8">
          Only workspace administrators can change settings.
        </div>
      )}
    </div>
  );
}
