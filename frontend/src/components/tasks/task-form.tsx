'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { WorkspaceMember } from '@/types/workspace';
import type { Task } from '@/types/task';
const schema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().max(5000).optional(),
  status: z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
  assigneeId: z.string().optional(),
  dueDate: z.string().optional(),
  estimatedDuration: z.coerce.number().int().min(1).max(3650).optional(),
});
export type TaskFormData = z.infer<typeof schema>;
export function TaskForm({
  task,
  initialStatus,
  members,
  onSubmit,
  onCancel,
}: {
  task?: Task;
  initialStatus?: Task['status'];
  members: WorkspaceMember[];
  onSubmit: (data: TaskFormData) => void | Promise<void>;
  onCancel: () => void;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: task?.title ?? '',
      description: task?.description ?? '',
      status: task?.status ?? initialStatus ?? 'TODO',
      priority: task?.priority ?? 'MEDIUM',
      assigneeId: task?.assigneeId ?? '',
      dueDate: task?.dueDate?.slice(0, 10) ?? '',
      estimatedDuration: task?.estimatedDuration ?? 1,
    },
  });
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <label className="block text-sm font-medium">
        Title
        <input className="input mt-1" {...register('title')} />
        {errors.title && (
          <span className="text-xs text-destructive">
            {errors.title.message}
          </span>
        )}
      </label>
      <label className="block text-sm font-medium">
        Description
        <textarea
          className="input mt-1 min-h-24"
          {...register('description')}
        />
        {errors.description && (
          <span className="text-xs text-destructive">
            {errors.description.message}
          </span>
        )}
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Status
          <select className="input mt-1" {...register('status')}>
            <option value="TODO">To do</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="IN_REVIEW">In review</option>
            <option value="DONE">Done</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          Priority
          <select className="input mt-1" {...register('priority')}>
            <option>LOW</option>
            <option>MEDIUM</option>
            <option>HIGH</option>
            <option>URGENT</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          Assignee
          <select className="input mt-1" {...register('assigneeId')}>
            <option value="">Unassigned</option>
            {members.map((member) => (
              <option key={member.user.id} value={member.user.id}>
                {member.user.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Due date (manual deadline)
          <input type="date" className="input mt-1" {...register('dueDate')} />
        </label>
        <label className="text-sm font-medium">
          Estimated duration (days)
          <input
            type="number"
            min={1}
            max={3650}
            className="input mt-1"
            {...register('estimatedDuration')}
          />
          {errors.estimatedDuration && (
            <span className="text-xs text-destructive">
              {errors.estimatedDuration.message}
            </span>
          )}
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button disabled={isSubmitting} className="btn-primary">
          {task ? 'Save changes' : 'Create task'}
        </button>
      </div>
    </form>
  );
}
