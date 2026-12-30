import axios from 'axios';
import type { SessionResponse } from '@/types';

export const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
});

let accessToken: string | null = null;
let csrfToken: string | null = null;
export const tokenStore = {
  get access() {
    return accessToken;
  },
  set session(value: SessionResponse | null) {
    accessToken = value?.accessToken ?? null;
    csrfToken = value?.csrfToken ?? null;
  },
  clear() {
    accessToken = null;
    csrfToken = null;
  },
};
api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  const csrf =
    typeof document !== 'undefined'
      ? (document.cookie.match(/(?:^|;\s*)kollab_csrf_token=([^;]+)/)?.[1] ??
        csrfToken)
      : csrfToken;
  if (csrf && config.method && config.method !== 'get')
    config.headers['x-csrf-token'] = csrf;
  return config;
});
let refreshPromise: Promise<SessionResponse> | null = null;
export function refreshSession() {
  refreshPromise ??= api
    .post<SessionResponse>('/auth/refresh')
    .then((r) => {
      tokenStore.session = r.data;
      return r.data;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (
      error.response?.status !== 401 ||
      original?._retry ||
      /\/auth\/(?:refresh|register|login|logout)$/.test(original?.url ?? '')
    )
      throw error;
    original._retry = true;
    try {
      await refreshSession();
      return api(original);
    } catch (refreshError) {
      tokenStore.clear();
      window.dispatchEvent(new Event('auth:logout'));
      throw refreshError;
    }
  },
);
