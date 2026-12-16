// Number, date and column formatting shared by every page.

// Columns whose numbers are amounts of money in text-to-SQL results.
export const MONEY_COLUMN = /(revenue|price|amount|sales|spent|aov|value)/i;

export const money = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const count = (value) => Number(value || 0).toLocaleString('en-US');

export const compactNumber = (value) =>
  Number(value).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export const compactMoney = (value) => `$${compactNumber(value)}`;

const parseDay = (iso) => new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);

export const formatDay = (iso) =>
  parseDay(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export const formatMonth = (ym, withYear = false) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });

export const humanize = (column) => {
  const text = String(column).replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const formatCell = (column, value) => {
  if (typeof value === 'number') {
    return MONEY_COLUMN.test(column) ? money(value) : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  return value === null || value === undefined ? '—' : String(value);
};
