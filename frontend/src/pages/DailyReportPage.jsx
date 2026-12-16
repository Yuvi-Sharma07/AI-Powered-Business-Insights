import { CircleCheck, FileText } from 'lucide-react';
import DayRow from '../components/DayRow';
import Tick from '../components/Tick';
import { count, money } from '../lib/format';

const byDateDesc = (a, b) => String(b.date).localeCompare(String(a.date));

export default function DailyReportPage({ latestInsight, anomalies }) {
  const flaggedDays = anomalies.filter((d) => d.is_anomaly).sort(byDateDesc);
  const recentDays = [...anomalies].sort(byDateDesc).slice(0, 7);
  const z = latestInsight ? Number(latestInsight.anomaly_score).toFixed(2) : null;

  return (
    <div className="report-grid">
      <section className="card report">
        {latestInsight ? (
          <>
            <p className="report-summary">{latestInsight.summary_report}</p>

            <h2 className="section-label">Key figures</h2>
            <dl className="figures">
              <dt>Revenue</dt>
              <dd>{money(latestInsight.total_revenue)}</dd>
              <dt>Completed orders</dt>
              <dd>{count(latestInsight.order_count)}</dd>
              <dt>Average order value</dt>
              <dd>
                {money(latestInsight.order_count > 0 ? Number(latestInsight.total_revenue) / latestInsight.order_count : 0)}
              </dd>
              <dt>Z-score</dt>
              <dd>{z}</dd>
            </dl>

            <h2 className="section-label">Outlier check</h2>
            {latestInsight.anomaly_detected ? (
              <div className="verdict flagged">
                <Tick label="Flagged" />
                <div>
                  <div className="verdict-title">Revenue outlier</div>
                  <div className="verdict-body">Z-score {z} is beyond the ±2.0 threshold</div>
                </div>
              </div>
            ) : (
              <div className="verdict">
                <CircleCheck className="verdict-ok" strokeWidth={1.75} />
                <div>
                  <div className="verdict-title">Within the normal range</div>
                  <div className="verdict-body">Z-score {z}, threshold ±2.0</div>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="empty-state">
            <FileText strokeWidth={1.5} />
            <h3>No daily report yet</h3>
            <p>
              Run <code>python scripts/daily_report.py --run-now</code> in the backend folder to write one
            </p>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2>Daily revenue</h2>
            <p>Days beyond ±2.0 standard deviations are flagged</p>
          </div>
        </div>
        <div className="card-body">
          {flaggedDays.length > 0 && (
            <>
              <h3 className="subhead">Flagged days</h3>
              <ul className="day-list" aria-label="Flagged days">
                {flaggedDays.slice(0, 8).map((d) => (
                  <DayRow key={`f-${d.date}`} day={d} />
                ))}
              </ul>
            </>
          )}
          <h3 className="subhead">Last 7 days</h3>
          {recentDays.length ? (
            <ul className="day-list" aria-label="Last 7 days">
              {recentDays.map((d) => (
                <DayRow key={`r-${d.date}`} day={d} />
              ))}
            </ul>
          ) : (
            <p className="empty">No completed orders yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}
