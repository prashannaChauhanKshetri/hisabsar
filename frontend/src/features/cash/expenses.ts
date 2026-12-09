import type { ExpenseInPaidFromEnum, WhatForEnum } from '@/api/model';

/** What an expense was for (2F, Q18), in the order the owner chooses from. Optional. */
export const WHAT_FOR: readonly WhatForEnum[] = [
  'RENT',
  'ELECTRICITY',
  'STAFF',
  'TRANSPORT',
  'TEA',
  'SUPPLIES',
  'OTHER',
];

/** Where an expense outside the drawer was paid from (Q20). */
export const PAID_FROM: readonly ExpenseInPaidFromEnum[] = ['BANK', 'QR', 'OWNER'];
