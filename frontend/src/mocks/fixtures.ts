// Demo data for the mock API (dev and tests only; never bundled in production).
// Plan §12.13: realistic Femina data, never lorem ipsum. The owner is a fictional demo person.

import type { Session } from '@/api/model';

export const DEMO_TENANT = { slug: 'femina', name: 'Femina' } as const;

export const DEMO_OWNER = {
  id: '0193b0a2-7c1e-7d42-9a51-6f0c2e4b9d10',
  fullName: 'Sunita Thapa',
  email: 'owner@femina.test',
  password: 'femina-demo-2083',
  /** Fixed TOTP code for the demo; the real server verifies a time-based code (django-otp). */
  otp: '123456',
} as const;

/** Every permission code from plan §10.1: the Owner holds them all (ADR 0007). */
export const OWNER_PERMISSIONS = [
  'sales.create',
  'sales.hold',
  'sales.discount_over_limit',
  'sales.cancel',
  'returns.create',
  'catalog.view',
  'catalog.edit',
  'prices.edit',
  'cost_price.view',
  'stock.adjust',
  'stock.count',
  'labels.print',
  'purchases.create',
  'suppliers.pay',
  'ledgers.view',
  'reports.view',
  'cash.close_session',
  'users.manage',
  'settings.edit',
  'devices.manage',
] as const;

export const OWNER_SESSION: Session = {
  user: { id: DEMO_OWNER.id, fullName: DEMO_OWNER.fullName, email: DEMO_OWNER.email },
  tenant: { ...DEMO_TENANT },
  permissions: [...OWNER_PERMISSIONS],
};

/** Failed password attempts before lockout (plan §10.2, django-axes). */
export const MAX_FAILED_LOGINS = 5;
