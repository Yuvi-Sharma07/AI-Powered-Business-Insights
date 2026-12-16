import { describe, expect, it } from 'vitest';
import { compactMoney, count, formatCell, formatDay, formatMonth, humanize, money } from './format';

describe('format helpers', () => {
  it('formats money with two decimals, including numeric strings from the API', () => {
    expect(money(1234.5)).toBe('$1,234.50');
    expect(money('1284.97')).toBe('$1,284.97');
    expect(money(undefined)).toBe('—');
  });

  it('formats counts and compact axis labels', () => {
    expect(count(1234)).toBe('1,234');
    expect(count(undefined)).toBe('0');
    expect(compactMoney(140000)).toBe('$140K');
  });

  it('formats dates in UTC so the day never shifts', () => {
    expect(formatDay('2026-12-15')).toBe('Dec 15, 2026');
    expect(formatDay('2026-12-15T23:30:00')).toBe('Dec 15, 2026');
    expect(formatMonth('2026-01')).toBe('Jan');
    expect(formatMonth('2026-01', true)).toBe('Jan 2026');
  });

  it('turns snake_case columns into sentence-case headers', () => {
    expect(humanize('total_sold')).toBe('Total sold');
    expect(humanize('region_name')).toBe('Region name');
  });

  it('formats money columns as currency and other numbers as plain figures', () => {
    expect(formatCell('revenue', 1500)).toBe('$1,500.00');
    expect(formatCell('total_price', 9.5)).toBe('$9.50');
    expect(formatCell('total_sold', 1500)).toBe('1,500');
    expect(formatCell('name', null)).toBe('—');
    expect(formatCell('name', 'East')).toBe('East');
  });
});
