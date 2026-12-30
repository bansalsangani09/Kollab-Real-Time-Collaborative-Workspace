'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  UsersRound,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { useTheme } from '@/providers/theme-provider';
import { NotificationBell } from '@/components/notifications/notification-list';
import { GlobalSearch } from './global-search';
import { useSocket } from '@/hooks/use-socket';
const items = [
  [LayoutDashboard, 'Overview', '/dashboard'],
  [UsersRound, 'My Workspaces', '/dashboard/workspaces'],
  [ClipboardList, 'My Tasks', '/dashboard/my-tasks'],
  [Bell, 'Notifications', '/dashboard/notifications'],
  [UsersRound, 'Activity', '/dashboard/activity'],
  [Settings, 'Settings', '/dashboard/settings'],
] as const;
export function DashboardShell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const path = usePathname();
  const router = useRouter();
  const workspaceId = useParams()?.workspaceId;
  const { joinWorkspace, leaveWorkspace } = useSocket();
  useEffect(() => {
    if (typeof workspaceId !== 'string') return;
    joinWorkspace(workspaceId);
    const revoked = (event: Event) => {
      if ((event as CustomEvent<string>).detail === workspaceId)
        router.replace('/dashboard/workspaces');
    };
    window.addEventListener('workspace:revoked', revoked);
    return () => {
      leaveWorkspace(workspaceId);
      window.removeEventListener('workspace:revoked', revoked);
    };
  }, [workspaceId, joinWorkspace, leaveWorkspace, router]);
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const toggleTheme = () =>
    setTheme(
      theme === 'dark' ? 'light' : theme === 'light' ? 'system' : 'dark',
    );
  return (
    <div className="flex min-h-screen bg-background">
      <aside
        className={`${mobile ? 'fixed inset-y-0 left-0 z-20 flex' : 'hidden md:flex'} ${collapsed ? 'w-[76px]' : 'w-64'} flex-col border-r bg-white p-4 transition-all dark:bg-slate-950`}
      >
        <div className="flex items-center justify-between">
          <Link href="/dashboard" className="flex items-center gap-2 font-bold">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
              K
            </span>
            {!collapsed && 'Kollab'}
          </Link>
          {mobile && (
            <button onClick={() => setMobile(false)} className="btn-ghost p-2">
              <X size={18} />
            </button>
          )}
        </div>
        <nav className="mt-8 flex-1 space-y-1">
          {items.map(([Icon, label, href]) => (
            <Link
              key={label}
              href={href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${path === href ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
            >
              <Icon size={18} />
              {!collapsed && label}
            </Link>
          ))}
        </nav>
        <button
          onClick={async () => {
            await logout();
            router.replace('/');
          }}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <LogOut size={18} />
          {!collapsed && 'Log out'}
        </button>
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="mt-2 hidden items-center justify-center rounded-lg p-2 text-muted-foreground hover:bg-muted md:flex"
        >
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b bg-white/80 px-4 backdrop-blur md:px-8 dark:bg-slate-950/80">
          <button
            onClick={() => setMobile(true)}
            className="btn-ghost p-2 md:hidden"
          >
            <Menu size={19} />
          </button>
          <div className="hidden items-center gap-2 text-sm text-muted-foreground md:flex">
            <span>Workspace</span>
            <ChevronRight size={14} />
            <span className="font-medium text-foreground">
              {path.includes('workspaces') ? 'Workspaces' : 'Overview'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <GlobalSearch />
            <button
              className="btn-ghost p-2"
              aria-label="Toggle theme"
              onClick={toggleTheme}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <NotificationBell />
            <Link
              href="/dashboard/settings"
              aria-label="Profile settings"
              className="ml-2 grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-primary/10 text-sm font-semibold text-primary"
            >
              {user?.avatarUrl ? (
                <Image
                  unoptimized
                  width={32}
                  height={32}
                  src={user.avatarUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                user?.name?.charAt(0).toUpperCase()
              )}
            </Link>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
