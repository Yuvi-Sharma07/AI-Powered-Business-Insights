import { ArrowRight } from 'lucide-react';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Tick from '../components/Tick';
import { AXIS_TICK, CHART } from '../lib/chart';
import { compactMoney, count, formatDay, formatMonth, money } from '../lib/format';

function TrendTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const point = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-title">{formatMonth(point.month, true)}</div>
      <div className="chart-tooltip-row">
        <span>Revenue</span>
        <strong>{money(point.revenue)}</strong>
      </div>
      <div className="chart-tooltip-row">
        <span>Orders</span>
        <strong>{count(point.order_count)}</strong>
      </div>
    </div>
  );
}

const regionColor = (index) =>
  index === 0 ? CHART.accent : CHART.neutral[Math.min(index - 1, CHART.neutral.length - 1)];

export default function DashboardPage({ data, onOpenReport }) {
  const { kpis, trends, products, regions, latestInsight } = data;
  const sortedRegions = [...regions].sort((a, b) => b.revenue - a.revenue);
  const regionTotal = sortedRegions.reduce((sum, r) => sum + (r.revenue || 0), 0);
  const topProductRevenue = products.reduce((max, p) => Math.max(max, p.revenue || 0), 0);
  const lastTrendIndex = trends.length - 1;

  return (
    <>
      <div className="kpi-grid">
        <div className="card kpi">
          <div className="kpi-label">Revenue</div>
          <div className="kpi-value">{money(kpis.totalRevenue)}</div>
          <div className="kpi-note">Completed orders</div>
        </div>
        <div className="card kpi">
          <div className="kpi-label">Orders</div>
          <div className="kpi-value">{count(kpis.totalOrders)}</div>
          <div className="kpi-note">{count(Math.round(kpis.ordersPerMonth))} a month on average</div>
        </div>
        <div className="card kpi">
          <div className="kpi-label">Average order value</div>
          <div className="kpi-value">{money(kpis.averageOrderValue)}</div>
          <div className="kpi-note">Revenue per completed order</div>
        </div>
        <div className="card kpi">
          <div className="kpi-label">
            {kpis.flaggedDays > 0 && <Tick label="Flagged" />}
            Flagged days
          </div>
          <div className={`kpi-value ${kpis.flaggedDays > 0 ? 'flagged' : ''}`} data-testid="flagged-days">
            {count(kpis.flaggedDays)}
          </div>
          <div className="kpi-note">Daily revenue beyond ±2 standard deviations</div>
        </div>
      </div>

      {latestInsight && (
        <section className="card report-teaser">
          <span className="meta">Daily report · {formatDay(latestInsight.date)}</span>
          <p>{latestInsight.summary_report}</p>
          <button type="button" className="link-button" onClick={onOpenReport}>
            Read report
            <ArrowRight strokeWidth={1.5} />
          </button>
        </section>
      )}

      <div className="dash-grid">
        <section className="card span-all">
          <div className="card-header">
            <div>
              <h2>Revenue by month</h2>
              <p>Completed orders, with the latest month marked</p>
            </div>
            <div className="chart-legend">
              <span className="legend-key">
                <span className="legend-line" />
                Revenue
              </span>
              <span className="legend-key">
                <span className="legend-bar" />
                Orders
              </span>
            </div>
          </div>
          <div className="card-body">
            {trends.length ? (
              <div className="main-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trends} margin={{ top: 12, right: 0, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke={CHART.grid} />
                    <XAxis
                      dataKey="month"
                      tick={AXIS_TICK}
                      tickLine={false}
                      axisLine={{ stroke: CHART.grid }}
                      tickFormatter={(m, i) => formatMonth(m, i === 0 || String(m).endsWith('-01'))}
                      minTickGap={8}
                    />
                    <YAxis yAxisId="revenue" tick={AXIS_TICK} tickLine={false} axisLine={false} width={56} tickFormatter={compactMoney} />
                    <YAxis yAxisId="orders" orientation="right" tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
                    <Tooltip content={<TrendTooltip />} cursor={{ fill: 'rgba(28, 27, 25, 0.04)' }} />
                    <Bar yAxisId="orders" dataKey="order_count" name="Orders" fill={CHART.bar} radius={[3, 3, 0, 0]} maxBarSize={28} />
                    <Line
                      yAxisId="revenue"
                      type="monotone"
                      dataKey="revenue"
                      name="Revenue"
                      stroke={CHART.accent}
                      strokeWidth={2}
                      dot={(props) =>
                        props.index === lastTrendIndex ? (
                          <circle key="last" cx={props.cx} cy={props.cy} r={4.5} fill={CHART.accent} stroke="#ffffff" strokeWidth={2} />
                        ) : (
                          <g key={`d-${props.index}`} />
                        )
                      }
                      activeDot={{ r: 4, fill: CHART.accent, stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="empty">No completed orders yet. Import a CSV to see monthly revenue.</p>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2>Top products</h2>
              <p>By revenue from completed orders</p>
            </div>
          </div>
          <div className="card-body">
            {products.length ? (
              <ol className="rank-list">
                {products.map((p, i) => (
                  <li className="rank-row" key={p.name}>
                    <span className="rank-index">{i + 1}</span>
                    <span className="rank-name" title={p.name}>
                      {p.name}
                    </span>
                    <span className="rank-value">{money(p.revenue)}</span>
                    <span className="rank-sub">
                      {p.category} · {count(p.quantity_sold)} sold
                    </span>
                    <span className="rank-bar">
                      <span style={{ width: `${topProductRevenue ? (p.revenue / topProductRevenue) * 100 : 0}%` }} />
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="empty">No product sales yet.</p>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2>Revenue by region</h2>
              <p>Share of completed revenue</p>
            </div>
          </div>
          <div className="card-body">
            {sortedRegions.length ? (
              <>
                <div className="share-bar" role="img" aria-label="Revenue share by region">
                  {sortedRegions.map((r, i) => (
                    <span key={r.region} style={{ flexBasis: `${(r.revenue / regionTotal) * 100}%`, background: regionColor(i) }} />
                  ))}
                </div>
                <ul className="share-list">
                  {sortedRegions.map((r, i) => (
                    <li className="share-row" key={r.region}>
                      <span className="share-swatch" style={{ background: regionColor(i) }} />
                      <span>{r.region}</span>
                      <span>{money(r.revenue)}</span>
                      <span className="share-pct">{((r.revenue / regionTotal) * 100).toFixed(1)}%</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="empty">No regional sales yet.</p>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
