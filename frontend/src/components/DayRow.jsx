import Tick from './Tick';
import { formatDay, money } from '../lib/format';

export default function DayRow({ day }) {
  return (
    <li className={`day-row ${day.is_anomaly ? 'flagged' : ''}`}>
      {day.is_anomaly ? <Tick label="Flagged" /> : <span />}
      <span>
        <span className="day-date">{formatDay(day.date)}</span>
        <span className="day-z">z {Number(day.z_score).toFixed(2)}</span>
      </span>
      <span className="day-value">{money(day.total_revenue)}</span>
    </li>
  );
}
