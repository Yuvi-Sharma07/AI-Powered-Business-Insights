import { describe, expect, it } from 'vitest';
import { chartableKeys } from './chart';

describe('chartableKeys', () => {
  it('picks the first text column and the first number column in query order', () => {
    const rows = [
      { region: 'East', orders: 4, revenue: 10 },
      { region: 'West', orders: 2, revenue: 20 },
    ];
    expect(chartableKeys(rows, ['region', 'revenue', 'orders'])).toEqual({ xKey: 'region', yKey: 'revenue' });
  });

  it('returns null when there is nothing to chart', () => {
    expect(chartableKeys([{ region: 'East', revenue: 1 }], ['region', 'revenue'])).toBeNull();
    expect(chartableKeys([{ a: 'x' }, { a: 'y' }], ['a'])).toBeNull();
  });
});
