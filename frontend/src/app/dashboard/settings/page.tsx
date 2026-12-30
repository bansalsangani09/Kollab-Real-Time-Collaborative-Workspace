'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { isAxiosError } from 'axios';
import { useAuth } from '@/hooks/use-auth';
import { api } from '@/lib/api';
import { useTheme } from '@/providers/theme-provider';
import type { User } from '@/types';

function errorMessage(error: unknown, fallback: string) {
  const message = isAxiosError(error)
    ? error.response?.data?.message
    : undefined;
  return Array.isArray(message)
    ? message.join(' ')
    : typeof message === 'string'
      ? message
      : fallback;
}

function Profile({ user }: { user: User }) {
  const { updateProfile } = useAuth();
  const [name, setName] = useState(user.name);
  const [avatar, setAvatar] = useState(user.avatarUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback('');
    try {
      await updateProfile({
        name: name.trim(),
        avatarUrl: avatar.trim() || null,
      });
      setFeedback('Profile saved.');
    } catch (error) {
      setFeedback(errorMessage(error, 'Unable to save your profile.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="card mt-8 space-y-4">
      <h2 className="font-semibold">Profile</h2>
      <p className="text-sm text-muted-foreground">{user.email}</p>
      <label className="block text-sm font-medium">
        Name
        <input
          className="input mt-1"
          required
          minLength={2}
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label className="block text-sm font-medium">
        Avatar URL
        <input
          className="input mt-1"
          type="url"
          value={avatar}
          onChange={(event) => setAvatar(event.target.value)}
        />
      </label>
      <button className="btn-primary" disabled={busy || name.trim().length < 2}>
        Save profile
      </button>
      {feedback && (
        <p role="status" className="text-sm">
          {feedback}
        </p>
      )}
    </form>
  );
}

function PasswordForm() {
  const { logout } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get('newPassword'));
    if (newPassword !== form.get('confirmation')) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.patch('/users/me/password', {
        currentPassword: form.get('currentPassword'),
        newPassword,
      });
      await logout().catch(() => undefined);
      router.replace('/login?passwordChanged=1');
    } catch (failure) {
      setError(errorMessage(failure, 'Unable to change your password.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={changePassword} className="card mt-6 space-y-4">
      <h2 className="font-semibold">Change password</h2>
      <p className="text-sm text-muted-foreground">
        Changing your password signs you out. Sign back in with your new
        password.
      </p>
      <label className="block text-sm font-medium">
        Current password
        <input
          className="input mt-1"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      <label className="block text-sm font-medium">
        New password
        <input
          className="input mt-1"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
        />
      </label>
      <label className="block text-sm font-medium">
        Confirm new password
        <input
          className="input mt-1"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <button className="btn-primary" disabled={busy}>
        Change password
      </button>
    </form>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-bold">Settings</h1>
      {user && (
        <>
          <Profile key={user.id} user={user} />
          <PasswordForm />
        </>
      )}
      <label className="card mt-6 block font-semibold">
        Appearance
        <select
          className="input mt-4"
          value={theme}
          onChange={(event) =>
            setTheme(event.target.value as 'light' | 'dark' | 'system')
          }
        >
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
    </div>
  );
}
