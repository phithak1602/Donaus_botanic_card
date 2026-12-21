// REST client for /api. In ?fixture=design mode it answers from the design's sample data instead (no network).
import { runtimeConfig } from '@/app/config';
import { FIXTURE_MODE, LAB_ENABLED } from '@/app/env';

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    message?: string,
    public details?: unknown,
  ) {
    super(message ?? code);
  }
}

export const isApiError = (e: unknown, code?: string): e is ApiError =>
  e instanceof ApiError && (code == null || e.code === code);

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

let fixtureResolver: null | ((m: Method, path: string, body?: unknown) => Promise<unknown>) = null;

async function fixture(m: Method, path: string, body?: unknown) {
  if (!fixtureResolver) {
    const mod = await import('./fixtures');
    fixtureResolver = mod.resolveFixture;
  }
  return fixtureResolver(m, path, body);
}

export const useFixtures = () => FIXTURE_MODE && LAB_ENABLED;

export const REQUEST_TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 120_000;

type Read = (res: Response) => Promise<unknown>;

async function request<T>(
  method: Method,
  path: string,
  body?: unknown,
  timeoutMs = REQUEST_TIMEOUT_MS,
  read?: Read,
): Promise<T> {
  if (FIXTURE_MODE && LAB_ENABLED) return (await fixture(method, path, body)) as T;
  const url = runtimeConfig().apiBase.replace(/\/$/, '') + path;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  let text: string;
  try {
    res = await fetch(url, {
      method,
      credentials: 'include',
      headers: body != null && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: body == null ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (read && res.ok) return (await read(res)) as T;
    text = await res.text();
  } catch {
    throw new ApiError('OFFLINE', 0, 'Network unavailable');
  } finally {
    clearTimeout(timer);
  }
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(e?.code ?? `HTTP_${res.status}`, res.status, e?.message, e?.details);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  del: <T>(path: string) => request<T>('DELETE', path),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, form, UPLOAD_TIMEOUT_MS),
  blob: (path: string) => request<Blob>('GET', path, undefined, UPLOAD_TIMEOUT_MS, (res) => res.blob()),
};

/** URL of a server file (PDF receipt, CSV, share image) honouring config.js apiBase. */
export const apiUrl = (path: string) => runtimeConfig().apiBase.replace(/\/$/, '') + path;
