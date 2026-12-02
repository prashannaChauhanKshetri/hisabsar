// The one place the app talks HTTP. Orval's generated hooks call apiFetch (orval.config.ts).
//
// - Session cookie auth (HttpOnly, set by Django), so requests go same-origin with credentials.
// - Django CSRF: unsafe methods send the `csrftoken` cookie value in X-CSRFToken (plan §10.2).
// - Errors: non-2xx responses become ApiError carrying the RFC 9457 problem and its stable `code`,
//   which the UI translates. Network failures become ApiError with status 0.
// - No tenant is ever added here: the server reads it from the Host header (plan §6).

import type { Problem, ProblemCode } from '@/api/model';

export const API_BASE = '/api/v1';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export class ApiError extends Error {
  readonly status: number;
  readonly problem: Problem | null;

  constructor(status: number, problem: Problem | null) {
    super(problem?.title ?? (status === 0 ? 'Network error' : `HTTP ${String(status)}`));
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
  }

  /** Stable machine-readable reason: a ProblemCode, or `network_error` / `unknown`. */
  get code(): ProblemCode | 'network_error' | 'unknown' {
    if (this.status === 0) return 'network_error';
    return this.problem?.code ?? 'unknown';
  }
}

function isProblem(body: unknown): body is Problem {
  return typeof body === 'object' && body !== null && 'code' in body && 'status' in body;
}

/** Django's CSRF cookie. Read on every request because Django rotates it at login. */
function csrfToken(): string | undefined {
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith('csrftoken='))
    ?.slice('csrftoken='.length);
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json, application/problem+json');
  const token = SAFE_METHODS.has(method) ? undefined : csrfToken();
  if (token) headers.set('X-CSRFToken', token);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${url}`, {
      ...options,
      method,
      headers,
      credentials: 'same-origin',
    });
  } catch (cause) {
    // Aborts (e.g. TanStack Query cancelling a stale request) must stay aborts.
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new ApiError(0, null);
  }

  if (response.status === 204) return undefined as T;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, isProblem(body) ? body : null);
  return body as T;
}

/** Tells Orval's generated hooks what they really throw, so `error.code` is typed. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Orval requires this generic shape.
export type ErrorType<_T> = ApiError;
