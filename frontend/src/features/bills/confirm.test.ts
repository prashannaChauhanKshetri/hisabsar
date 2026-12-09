import { describe, expect, it } from 'vitest';

import { billSeq, typedBillNo } from './confirm';

describe('typing a bill number to cancel it', () => {
  const no = 'S2-R1-8283-000042';

  it('takes the whole number or its last part', () => {
    expect(billSeq(no)).toBe('42');
    expect(typedBillNo('s2-r1-8283-000042 ', no)).toBe(true);
    expect(typedBillNo('42', no)).toBe(true);
    expect(typedBillNo('000042', no)).toBe(true);
    expect(typedBillNo('४२', no)).toBe(true);
  });

  it('refuses anything else', () => {
    expect(typedBillNo('', no)).toBe(false);
    expect(typedBillNo('4', no)).toBe(false);
    expect(typedBillNo('420', no)).toBe(false);
    expect(typedBillNo('S2-R1-8283-000043', no)).toBe(false);
    expect(typedBillNo('8283-000042', no)).toBe(false);
  });
});
