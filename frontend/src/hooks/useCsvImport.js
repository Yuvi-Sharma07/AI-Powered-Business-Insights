import { useState } from 'react';
import { DEMO_ONLY, apiUrl, readErrorDetail } from '../lib/api';
import { count } from '../lib/format';

// CSV upload to the import endpoint. On success the dashboard reloads.
export function useCsvImport({ isOnline, onImported }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState(null);

  const upload = async (event) => {
    event?.preventDefault();
    if (!file) return;

    setUploading(true);
    setStatus(null);

    if (DEMO_ONLY || !isOnline) {
      setStatus({
        type: 'error',
        message: 'Sample data mode: nothing was imported. Run the full app with its backend to import a CSV',
      });
      setUploading(false);
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    try {
      const response = await fetch(apiUrl('/api/analytics/upload-csv'), { method: 'POST', body: formData });
      if (!response.ok) {
        throw new Error(await readErrorDetail(response, 'Failed to upload CSV file.'));
      }
      const data = await response.json();
      setStatus({
        type: 'success',
        message: `Imported ${count(data.rows_imported)} rows into ${count(data.orders_created)} orders. Updating the dashboard`,
      });
      setFile(null);
      setTimeout(async () => {
        await onImported();
        setStatus(null);
      }, 2000);
    } catch (err) {
      console.error(err);
      setStatus({ type: 'error', message: err.message });
    } finally {
      setUploading(false);
    }
  };

  return { file, setFile, uploading, status, upload };
}
