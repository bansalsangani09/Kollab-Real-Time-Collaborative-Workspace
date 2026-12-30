import { ActivityTimeline } from '@/components/workspaces/activity-timeline';

export default function ActivityPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-bold">Activity</h1>
      <ActivityTimeline />
    </div>
  );
}
