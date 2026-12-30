import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { PaginatedTasks, Task } from '@/types/task';

export type CachedTask = Task & { optimistic?: number };
type Cache = CachedTask | CachedTask[] | PaginatedTasks;
function isTask(value: unknown): value is CachedTask {
  return (
    !!value && typeof value === 'object' && 'id' in value && 'version' in value
  );
}
function isPage(value: unknown): value is PaginatedTasks {
  return (
    !!value &&
    typeof value === 'object' &&
    'items' in value &&
    Array.isArray(value.items)
  );
}

function update(
  cache: unknown,
  id: string,
  change: (task: CachedTask) => CachedTask | undefined,
): Cache | undefined {
  const apply = (task: CachedTask) => (task.id === id ? change(task) : task);
  if (Array.isArray(cache)) return cache.map(apply).filter(isTask);
  if (isPage(cache))
    return { ...cache, items: cache.items.map(apply).filter(isTask) };
  if (isTask(cache)) return apply(cache);
}

export function patchCachedTask(
  client: QueryClient,
  workspaceId: string,
  id: string,
  change: (task: CachedTask) => CachedTask | undefined,
) {
  for (const [key, data] of client.getQueriesData({ queryKey: ['tasks'] })) {
    if (key[1] !== workspaceId && key[1] !== 'mine') continue;
    const next = update(data, id, change);
    if (next) client.setQueryData(key, next);
  }
}

export function reconcileTask(client: QueryClient, task: Task) {
  patchCachedTask(client, task.workspaceId, task.id, (current) =>
    current.version > task.version ||
    (current.optimistic && current.version === task.version)
      ? current
      : task,
  );
  const key = ['tasks', task.workspaceId, task.id];
  client.setQueryData<CachedTask>(key, (current) =>
    current &&
    (current.version > task.version ||
      (current.optimistic && current.version === task.version))
      ? current
      : task,
  );
}

export function removeCachedTask(
  client: QueryClient,
  workspaceId: string,
  id: string,
) {
  patchCachedTask(client, workspaceId, id, () => undefined);
  const filters = { queryKey: ['tasks', workspaceId, id], exact: true };
  if (client.getQueryCache().find(filters)?.getObserversCount())
    void client.resetQueries(filters);
  else client.removeQueries(filters);
}

type Snapshot = {
  key: QueryKey;
  task: CachedTask;
  index: number;
  removed: boolean;
};
let optimisticId = 0;

export async function previewTaskChange(
  client: QueryClient,
  workspaceId: string,
  id: string,
  patch: Partial<Task> | null,
  expectedVersion?: number,
) {
  await Promise.all([
    client.cancelQueries({ queryKey: ['tasks', workspaceId] }),
    client.cancelQueries({ queryKey: ['tasks', 'mine'] }),
  ]);
  const token = ++optimisticId;
  const snapshots: Snapshot[] = [];
  for (const [key, cache] of client.getQueriesData({ queryKey: ['tasks'] })) {
    if (key[1] !== workspaceId && key[1] !== 'mine') continue;
    const list = Array.isArray(cache)
      ? cache
      : isPage(cache)
        ? cache.items
        : [];
    const index = list.findIndex((task) => task.id === id);
    const task =
      index >= 0
        ? list[index]
        : isTask(cache) && cache.id === id
          ? cache
          : undefined;
    if (
      !task ||
      (expectedVersion !== undefined && expectedVersion !== task.version)
    )
      continue;
    snapshots.push({ key, task, index, removed: !patch && index >= 0 });
    const next = update(cache, id, (current) =>
      patch || index < 0
        ? { ...current, ...patch, optimistic: token }
        : undefined,
    );
    if (next) client.setQueryData(key, next);
  }
  return { token, snapshots };
}

export function rollbackTaskChange(
  client: QueryClient,
  context?: Awaited<ReturnType<typeof previewTaskChange>>,
) {
  if (!context) return;
  for (const { key, task, index, removed } of context.snapshots) {
    client.setQueryData(key, (cache: unknown) => {
      if (removed) {
        const list = Array.isArray(cache)
          ? cache
          : isPage(cache)
            ? cache.items
            : null;
        if (!list || list.some((item) => item.id === task.id)) return cache;
        const next = [...list];
        next.splice(index, 0, task);
        return Array.isArray(cache)
          ? next
          : { ...(cache as PaginatedTasks), items: next };
      }
      return (
        update(cache, task.id, (current) =>
          current.optimistic === context.token ? task : current,
        ) ?? cache
      );
    });
  }
}
