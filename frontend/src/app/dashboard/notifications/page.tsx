import { NotificationList } from '@/components/notifications/notification-list';

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-bold">Notifications</h1>
      <div className="card mt-8">
        <NotificationList />
      </div>
    </div>
  );
}
