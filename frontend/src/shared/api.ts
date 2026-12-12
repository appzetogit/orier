/** Backend base URL, e.g. https://api.orier.app/v1. Dev default: the backend on this machine. */
export const API = ((import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:4000/v1').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** JSON (or FormData) request with the admin cookie. Throws ApiError with the server's message. */
export async function request<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const { body } = opts;
  const form = body instanceof FormData;
  const res = await fetch(API + path, {
    method: opts.method ?? (body === undefined ? 'GET' : 'POST'),
    credentials: 'include',
    headers: body === undefined || form ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError('Can’t reach the server. Check that the backend is running.', 0);
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error?.message ?? `Request failed (${res.status})`, res.status);
  return data as T;
}
