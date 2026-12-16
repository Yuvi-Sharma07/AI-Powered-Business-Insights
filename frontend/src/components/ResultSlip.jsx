import { ChevronRight } from 'lucide-react';
import InlineResultChart from './InlineResultChart';
import { count, formatCell, humanize } from '../lib/format';

// A text-to-SQL answer laid out as a ruled ledger slip: SQL, table, chart.
export default function ResultSlip({ sql, results, columns, truncated }) {
  const hasRows = results && results.length > 0;
  if (!sql && !hasRows) return null;

  return (
    <div className="slip">
      {sql && (
        <details className="slip-sql">
          <summary>
            <ChevronRight strokeWidth={1.5} />
            SQL query
          </summary>
          <pre>
            <code>{sql}</code>
          </pre>
        </details>
      )}

      {hasRows && (
        <>
          <div className="slip-table-wrap">
            <table className="slip-table">
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th key={col} className={typeof results[0][col] === 'number' ? 'num' : ''}>
                      {humanize(col)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {results.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {columns.map((col) => (
                      <td key={col} className={typeof row[col] === 'number' ? 'num' : ''}>
                        {formatCell(col, row[col])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {truncated && (
            <p className="slip-note">
              Showing the first {count(results.length)} rows. Ask a narrower question to see the rest
            </p>
          )}
          <InlineResultChart results={results} columns={columns} />
        </>
      )}
    </div>
  );
}
