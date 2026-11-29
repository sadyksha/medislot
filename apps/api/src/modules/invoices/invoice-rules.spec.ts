import {
  MAX_RANGE_DAYS,
  enumerateDates,
  formatInvoiceNumber,
  fromMinorUnits,
  nextInvoiceSequence,
  summarizeEarnings,
  toMinorUnits,
  totalAmount,
  validateRange,
} from './invoice-rules';

describe('invoice money rules', () => {
  it('adds fee and additional charges without floating-point drift', () => {
    // 0.1 + 0.2 is 0.30000000000000004 in floating point. Minor units keep it exact.
    expect(totalAmount('0.10', '0.20')).toBe('0.30');
    expect(totalAmount('1500.00', '0.00')).toBe('1500.00');
    expect(totalAmount('2500.50', '125.25')).toBe('2625.75');
  });

  it('converts amounts to minor units and back', () => {
    expect(toMinorUnits('19.99')).toBe(1999);
    expect(toMinorUnits(7)).toBe(700);
    expect(fromMinorUnits(5)).toBe('0.05');
    expect(() => toMinorUnits('abc')).toThrow();
  });
});

describe('invoice numbering', () => {
  it('formats a zero-padded number per year', () => {
    expect(formatInvoiceNumber(2026, 1)).toBe('INV-2026-0001');
    expect(formatInvoiceNumber(2026, 1234)).toBe('INV-2026-1234');
  });

  it('starts at 1 when there are no invoices for the year', () => {
    expect(nextInvoiceSequence([], 2026)).toBe(1);
    expect(nextInvoiceSequence(['INV-2025-0009'], 2026)).toBe(1);
  });

  it('continues from the highest existing number and never reuses gaps', () => {
    expect(nextInvoiceSequence(['INV-2026-0001', 'INV-2026-0003'], 2026)).toBe(4);
    expect(nextInvoiceSequence(['INV-2026-0002', 'INV-2025-0100'], 2026)).toBe(3);
  });

  it('ignores malformed numbers instead of producing NaN', () => {
    expect(nextInvoiceSequence(['INV-2026-abcd', 'INV-2026-0002'], 2026)).toBe(3);
  });
});

describe('date ranges', () => {
  it('enumerates every day inclusively, across a month boundary', () => {
    expect(enumerateDates({ from: '2026-11-29', to: '2026-12-02' })).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
  });

  it('rejects inverted, malformed, and over-long ranges', () => {
    expect(validateRange({ from: '2026-12-02', to: '2026-12-01' })).toMatch(/on or before/);
    expect(validateRange({ from: '2026-02-30', to: '2026-03-01' })).toMatch(/valid YYYY-MM-DD/);
    expect(validateRange({ from: '2026-01-01', to: '2027-01-02' })).toMatch(/at most/); // 367 days
    expect(validateRange({ from: '2026-01-01', to: '2026-12-31' })).toBeNull(); // 365 days
    expect(validateRange({ from: '2026-01-01', to: '2026-01-07' })).toBeNull();
    expect(MAX_RANGE_DAYS).toBe(366);
  });
});

describe('summarizeEarnings', () => {
  const range = { from: '2026-11-29', to: '2026-11-30', timeZone: 'Asia/Kathmandu' };

  it('groups paid invoices by clinic-local date, not UTC date', () => {
    // 2026-11-29 19:00 UTC is already 2026-11-30 00:45 in Asia/Kathmandu (UTC+5:45).
    const paid = [
      { at: new Date('2026-11-29T19:00:00Z'), amount: '1500.00', doctorId: 'd1', doctorName: 'Dr A' },
      { at: new Date('2026-11-29T05:00:00Z'), amount: '500.00', doctorId: 'd1', doctorName: 'Dr A' },
    ];
    const summary = summarizeEarnings(paid, [], range);

    expect(summary.days).toEqual([
      { date: '2026-11-29', count: 1, amount: '500.00' },
      { date: '2026-11-30', count: 1, amount: '1500.00' },
    ]);
    expect(summary.collected).toEqual({ count: 2, amount: '2000.00' });
  });

  it('ranks doctors by collected amount and keeps outstanding separate', () => {
    const paid = [
      { at: new Date('2026-11-29T06:00:00Z'), amount: '1500.00', doctorId: 'd1', doctorName: 'Dr Small' },
      { at: new Date('2026-11-29T06:00:00Z'), amount: '2500.00', doctorId: 'd2', doctorName: 'Dr Big' },
    ];
    const unpaid = [{ at: new Date('2026-11-29T06:00:00Z'), amount: '999.99', doctorId: 'd2', doctorName: 'Dr Big' }];
    const summary = summarizeEarnings(paid, unpaid, range);

    expect(summary.doctors.map((d) => d.fullName)).toEqual(['Dr Big', 'Dr Small']);
    expect(summary.outstanding).toEqual({ count: 1, amount: '999.99' });
  });

  it('returns zeroed days when nothing was paid', () => {
    const summary = summarizeEarnings([], [], range);
    expect(summary.days).toHaveLength(2);
    expect(summary.collected).toEqual({ count: 0, amount: '0.00' });
    expect(summary.doctors).toEqual([]);
  });

  it('drops rows outside the requested range', () => {
    const paid = [{ at: new Date('2026-12-05T06:00:00Z'), amount: '100.00', doctorId: 'd1', doctorName: 'Dr A' }];
    expect(summarizeEarnings(paid, [], range).collected.count).toBe(0);
  });
});
