import { http, HttpResponse } from 'msw';

import { server } from '@/mocks/node';

import { API_BASE, ApiError, apiFetch } from './api-client';

/** Captures the request MSW receives, so tests can inspect headers. */
function captureRequest(method: 'get' | 'post', path: string, response: () => Response) {
  const seen: Request[] = [];
  server.use(
    http[method](`${API_BASE}${path}`, ({ request }) => {
      seen.push(request);
      return response();
    }),
  );
  return seen;
}

describe('apiFetch', () => {
  afterEach(() => {
    document.cookie = 'csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('sends Django’s CSRF token on writes, but not on reads', async () => {
    document.cookie = 'csrftoken=abc123; path=/';
    const posts = captureRequest('post', '/x', () => HttpResponse.json({}));
    const gets = captureRequest('get', '/x', () => HttpResponse.json({}));

    await apiFetch('/x', { method: 'POST' });
    await apiFetch('/x');

    expect(posts[0]?.headers.get('X-CSRFToken')).toBe('abc123');
    expect(gets[0]?.headers.get('X-CSRFToken')).toBeNull();
  });

  it('turns problem+json into an ApiError with its stable code', async () => {
    captureRequest('post', '/x', () =>
      HttpResponse.json(
        { type: 't', title: 'Too many failed attempts', status: 429, code: 'account_locked' },
        { status: 429, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    );
    const error = await apiFetch('/x', { method: 'POST' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'account_locked' });
  });

  it('reports a non-problem error body as `unknown`, not a crash', async () => {
    captureRequest('get', '/x', () => new HttpResponse('<h1>Bad gateway</h1>', { status: 502 }));
    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 502, code: 'unknown' });
  });

  it('reports an unreachable server as network_error', async () => {
    captureRequest('get', '/x', () => HttpResponse.error());
    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 0, code: 'network_error' });
  });

  it('returns undefined for 204 No Content', async () => {
    captureRequest('post', '/x', () => new HttpResponse(null, { status: 204 }));
    await expect(apiFetch('/x', { method: 'POST' })).resolves.toBeUndefined();
  });
});
