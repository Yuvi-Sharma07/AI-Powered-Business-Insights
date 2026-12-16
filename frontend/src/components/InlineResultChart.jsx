import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS_TICK, CHART, chartableKeys } from '../lib/chart';
import { MONEY_COLUMN, compactMoney, compactNumber, formatCell, humanize } from '../lib/format';

// Bar chart of a text-to-SQL answer, with the accent on the largest value only.
export default function InlineResultChart({ results, columns }) {
  const keys = chartableKeys(results, columns);
  if (!keys) return null;
  const { xKey, yKey } = keys;
  const top = results.reduce((best, row, i) => (row[yKey] > results[best][yKey] ? i : best), 0);
  const isMoney = MONEY_COLUMN.test(yKey);

  return (
    <div className="slip-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={results} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis
            dataKey={xKey}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={{ stroke: CHART.grid }}
            interval={0}
            tickFormatter={(v) => (String(v).length > 14 ? `${String(v).slice(0, 13)}…` : v)}
          />
          <YAxis
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            width={56}
            tickFormatter={(v) => (isMoney ? compactMoney(v) : compactNumber(v))}
          />
          <Tooltip
            cursor={{ fill: 'rgba(28, 27, 25, 0.04)' }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="chart-tooltip">
                  <div className="chart-tooltip-title">{payload[0].payload[xKey]}</div>
                  <div className="chart-tooltip-row">
                    <span>{humanize(yKey)}</span>
                    <strong>{formatCell(yKey, payload[0].value)}</strong>
                  </div>
                </div>
              ) : null
            }
          />
          <Bar dataKey={yKey} radius={[3, 3, 0, 0]} maxBarSize={40}>
            {results.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={index === top ? CHART.accent : CHART.neutral[2]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
