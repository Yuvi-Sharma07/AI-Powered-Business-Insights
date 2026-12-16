import { useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { count } from '../lib/format';

export default function ImportPage({ csv }) {
  const { file, setFile, uploading, status, upload } = csv;
  const [dragging, setDragging] = useState(false);

  return (
    <section className="card upload">
      <p className="upload-intro">
        Each row is one line item. Rows are checked before anything is saved: if one is invalid, nothing is imported and the row is named.
      </p>

      <dl className="columns">
        <div className="columns-row">
          <dt>Required</dt>
          <dd>
            <code>order_date, customer_first_name, customer_last_name, customer_email, region, product_name, category, price, quantity</code>
          </dd>
        </div>
        <div className="columns-row">
          <dt>Optional</dt>
          <dd>
            <code>status</code> (blank means Completed), <code>order_id</code> (groups rows into one order)
          </dd>
        </div>
        <div className="columns-row">
          <dt>Dates</dt>
          <dd>
            <code>YYYY-MM-DD</code> or <code>YYYY-MM-DD HH:MM:SS</code>
          </dd>
        </div>
      </dl>

      <form onSubmit={upload}>
        <label
          htmlFor="csv-file-input"
          className={`dropzone ${dragging ? 'dragging' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files && e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
          }}
        >
          <Upload strokeWidth={1.5} />
          <span>
            <strong>Choose a CSV file</strong> or drop it here
          </span>
          <span className="dropzone-hint">.csv files only</span>
          {file && (
            <span className="file-chip">
              <FileSpreadsheet strokeWidth={1.5} />
              {file.name} · {count(Math.max(1, Math.round(file.size / 1024)))} KB
            </span>
          )}
        </label>
        <input
          type="file"
          accept=".csv"
          id="csv-file-input"
          data-testid="csv-file-input"
          hidden
          onChange={(e) => {
            if (e.target.files && e.target.files[0]) setFile(e.target.files[0]);
          }}
        />

        {status && (
          <div className={`notice ${status.type}`} role="status">
            {status.message}
          </div>
        )}

        <div className="actions">
          {file && (
            <button type="button" className="button secondary" onClick={() => setFile(null)}>
              Clear
            </button>
          )}
          <button type="submit" className="button primary" disabled={!file || uploading}>
            {uploading ? <div className="spinner" /> : <Upload strokeWidth={1.5} />}
            {uploading ? 'Importing' : 'Import'}
          </button>
        </div>
      </form>
    </section>
  );
}
