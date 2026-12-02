// MSW handlers for the auth endpoints in openapi.yaml. Hand-written (not Orval-generated) because a
// login mock must *behave*: count failures, lock out, require 2FA, reject unknown shops (ADR 0001).
// Response shapes are typed with the generated models, so contract drift is a type error.

import { delay, http, HttpResponse } from 'msw';

import type {
  LoginRequest,
  LoginResponse,
  OtpRequest,
  Problem,
  ProblemCode,
  Session,
} from '@/api/model';
import { API_BASE } from '@/lib/api-client';
import { tenantSlugFromHost } from '@/lib/tenant';

import { DEMO_OWNER, DEMO_TENANT, MAX_FAILED_LOGINS, OWNER_SESSION } from './fixtures';

/** Realistic network latency in dev (so loading states get seen), none in unit tests. */
const latency = () => delay(import.meta.env.MODE === 'test' ? 0 : 'real');

interface MockAuthState {
  stage: 'anonymous' | 'otp' | 'authenticated';
  failedLogins: number;
}

// Kept in sessionStorage so a dev page reload keeps you logged in, like a real session cookie.
const STATE_KEY = 'hs-mock-auth';
const INITIAL: MockAuthState = { stage: 'anonymous', failedLogins: 0 };

function readState(): MockAuthState {
  const raw = sessionStorage.getItem(STATE_KEY);
  return raw ? (JSON.parse(raw) as MockAuthState) : { ...INITIAL };
}

function writeState(state: MockAuthState): void {
  sessionStorage.setItem(STATE_KEY, JSON.stringify(state));
}

export function resetMockAuth(): void {
  sessionStorage.removeItem(STATE_KEY);
}

function problem(status: number, code: ProblemCode, title: string) {
  const body: Problem = { type: `https://hisabsar.com/problems/${code}`, title, status, code };
  return HttpResponse.json(body, {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

/** The real server resolves the shop from the Host header; so does the mock. */
function isKnownShop(request: Request): boolean {
  return tenantSlugFromHost(new URL(request.url).hostname) === DEMO_TENANT.slug;
}

export const handlers = [
  http.post(`${API_BASE}/auth/login`, async ({ request }) => {
    await latency();
    if (!isKnownShop(request)) return problem(404, 'tenant_not_found', 'Shop not found');

    const state = readState();
    if (state.failedLogins >= MAX_FAILED_LOGINS) {
      return problem(429, 'account_locked', 'Too many failed attempts');
    }

    const { email, password } = (await request.json()) as LoginRequest;
    if (email.trim().toLowerCase() !== DEMO_OWNER.email || password !== DEMO_OWNER.password) {
      writeState({ ...state, stage: 'anonymous', failedLogins: state.failedLogins + 1 });
      // Same answer for unknown email and wrong password: never reveal which accounts exist.
      return problem(401, 'invalid_credentials', 'Email or password is wrong');
    }

    writeState({ stage: 'otp', failedLogins: 0 });
    return HttpResponse.json<LoginResponse>({ next: 'otp' });
  }),

  http.post(`${API_BASE}/auth/2fa/verify`, async ({ request }) => {
    await latency();
    const state = readState();
    if (state.stage !== 'otp') return problem(401, 'not_authenticated', 'Log in first');

    const { code } = (await request.json()) as OtpRequest;
    if (code !== DEMO_OWNER.otp) return problem(401, 'invalid_otp', 'Wrong code');

    writeState({ ...state, stage: 'authenticated' });
    return HttpResponse.json<Session>(OWNER_SESSION);
  }),

  http.get(`${API_BASE}/auth/me`, async ({ request }) => {
    await latency();
    if (!isKnownShop(request)) return problem(404, 'tenant_not_found', 'Shop not found');
    if (readState().stage !== 'authenticated') {
      return problem(401, 'not_authenticated', 'Not logged in');
    }
    return HttpResponse.json<Session>(OWNER_SESSION);
  }),

  http.post(`${API_BASE}/auth/logout`, async () => {
    await latency();
    writeState({ ...readState(), stage: 'anonymous' });
    return new HttpResponse(null, { status: 204 });
  }),
];
