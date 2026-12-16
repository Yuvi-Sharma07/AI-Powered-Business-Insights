// Chart colours mirror the CSS tokens (SVG attributes need literal values).
export const CHART = {
  accent: '#1f6b4f',
  neutral: ['#56524b', '#86817a', '#b0aba2', '#d6d2ca'],
  bar: '#e6e3dc',
  grid: 'rgba(28, 27, 25, 0.06)',
};

export const AXIS_TICK = { fill: '#6f6b63', fontSize: 12, fontFamily: 'IBM Plex Mono, ui-monospace, monospace' };

// Picks the first text column and the first number column of a query result.
export const chartableKeys = (results, columns) => {
  if (!results || results.length < 2) return null;
  const keys = columns && columns.length ? columns : Object.keys(results[0]);
  let xKey = null;
  let yKey = null;
  for (const key of keys) {
    const sample = results[0][key];
    if (typeof sample === 'number' && !yKey) yKey = key;
    else if (typeof sample === 'string' && !xKey) xKey = key;
  }
  return xKey && yKey ? { xKey, yKey } : null;
};
