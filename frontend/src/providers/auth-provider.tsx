'use client';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState } from 'react';
import { api, refreshSession, tokenStore } from '@/lib/api';
import type { AuthCredentials, RegisterInput, User } from '@/types';
type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (data: AuthCredentials) => Promise<void>;
  register: (data: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (data: {
    name: string;
    avatarUrl: string | null;
  }) => Promise<void>;
};
const AuthContext = createContext<AuthContextValue | undefined>(undefined);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const restore = async () => {
      try {
        const data = await refreshSession();
        setUser(data.user);
      } catch {
        tokenStore.clear();
      } finally {
        setLoading(false);
      }
    };
    void restore();
    const onLogout = () => {
      client.clear();
      setUser(null);
    };
    window.addEventListener('auth:logout', onLogout);
    return () => window.removeEventListener('auth:logout', onLogout);
  }, [client]);
  const login = async (data: AuthCredentials) => {
    const response = await api.post('/auth/login', data);
    tokenStore.session = response.data;
    setUser(response.data.user);
  };
  const register = async (data: RegisterInput) => {
    const response = await api.post('/auth/register', data);
    tokenStore.session = response.data;
    setUser(response.data.user);
  };
  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      tokenStore.clear();
      client.clear();
      setUser(null);
    }
  };
  const updateProfile = async (data: {
    name: string;
    avatarUrl: string | null;
  }) => {
    const updated = await api.patch<User>('/users/me', data);
    setUser(updated.data);
    void client.invalidateQueries({ queryKey: ['workspaces'] });
  };
  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, logout, updateProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used within AuthProvider');
  return value;
}
