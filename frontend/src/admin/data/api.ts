import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { notifications } from '@mantine/notifications';
import { ApiError, request } from '../../shared/api.ts';
import type { Admin } from './model.ts';

interface Session {
  /** undefined = not checked yet, null = signed out. */
  me: Admin | null | undefined;
  /** Bumped after every successful admin action: every mounted useApi refetches. */
  rev: number;
}
export const useSession = create<Session>(() => ({ me: undefined, rev: 0 }));

export async function api<T = unknown>(path: string, opts?: { method?: string; body?: unknown }) {
  try {
    return await request<T>(path, opts);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && !path.startsWith('/admin/auth/login')) useSession.setState({ me: null });
    throw e;
  }
}

export const checkSession = () =>
  api<Admin>('/admin/auth/me').then(
    me => useSession.setState({ me }),
    () => useSession.setState({ me: null }),
  );
export const login = (email: string, password: string) =>
  api<Admin>('/admin/auth/login', { body: { email, password } }).then(me => useSession.setState({ me }));
export const logout = () => api('/admin/auth/logout', { method: 'POST' }).finally(() => useSession.setState({ me: null }));

/** Runs an admin action: shows the server's message on failure, refreshes every open view on success. */
export async function act(p: Promise<unknown>, ok?: string) {
  try {
    await p;
  } catch (e) {
    notifications.show({ color: 'red', message: (e as Error).message });
    return false;
  }
  if (ok) notifications.show({ color: 'teal', message: ok });
  useSession.setState(s => ({ rev: s.rev + 1 }));
  return true;
}

/** Uploads an image, returns its URL (the server only accepts its own upload URLs in events/interests). */
export async function upload(file: File, kind: 'event' | 'landing' | 'interest' | 'broadcast') {
  const form = new FormData();
  form.append('file', file);
  try {
    return await api<{ url: string }>(`/admin/media?kind=${kind}`, { body: form }).then(r => r.url);
  } catch (e) {
    notifications.show({ color: 'red', message: (e as Error).message });
    return null;
  }
}

/**
 * GET with optional polling (slower while the tab is hidden). Keeps the last data while a new path loads.
 * ponytail: polling instead of the /admin socket; switch to socket.io-client if 2-5 s staleness ever matters.
 */
export function useApi<T>(path: string | null, pollMs = 0) {
  const rev = useSession(s => s.rev);
  const [state, setState] = useState<{ data?: T; error?: ApiError; path?: string }>({});
  useEffect(() => {
    if (!path) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = () =>
      api<T>(path)
        .then(
          data => live && setState({ data, path }),
          (error: ApiError) => live && setState(s => ({ ...s, error })),
        )
        .finally(() => {
          if (live && pollMs) timer = setTimeout(load, document.hidden ? pollMs * 5 : pollMs);
        });
    load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, rev, pollMs]);
  return { data: state.data, error: state.error, fresh: state.path === path };
}
