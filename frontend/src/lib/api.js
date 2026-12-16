// Empty by default: requests go to relative /api/... paths, which the Vite dev
// server (vite.config.js) and nginx (nginx.conf) proxy to the backend.
// Set VITE_API_BASE_URL at build time to call a backend on another origin.
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

// Static demo builds (e.g. the GitHub Pages live demo) have no backend: they
// skip API calls and run entirely on the built-in sample data.
export const DEMO_ONLY = import.meta.env.VITE_DEMO_MODE === 'true';

export const apiUrl = (path) => `${API_BASE_URL}${path}`;

// Extracts a readable error message from a failed API response, including
// non-JSON bodies (e.g. a proxy error page) and FastAPI validation errors.
export const readErrorDetail = async (response, fallback) => {
  try {
    const data = await response.json();
    if (typeof data.detail === 'string') return data.detail;
    if (Array.isArray(data.detail)) {
      return data.detail.map((d) => d.msg || JSON.stringify(d)).join('; ');
    }
  } catch {
    // Body was not JSON; fall through to the status text.
  }
  return `${fallback} (HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''})`;
};
