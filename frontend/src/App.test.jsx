import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from './App';

const LIVE = {
  '/api/health': { status: 'online' },
  '/api/analytics/revenue-by-region': [
    { region: 'East', revenue: 190265.68 },
    { region: 'North', revenue: 142238.02 },
  ],
  '/api/analytics/top-products': [
    { name: 'Standing Desk (Dual Motor)', category: 'Furniture', quantity_sold: 395, revenue: 177750 },
  ],
  '/api/analytics/monthly-trends': [
    { month: '2026-11', revenue: 40000, order_count: 60 },
    { month: '2026-12', revenue: 20000, order_count: 40 },
  ],
  '/api/analytics/anomalies': [
    { date: '2026-12-14', total_revenue: 2279.95, z_score: 0.08, is_anomaly: false },
    { date: '2026-11-01', total_revenue: 57302.6, z_score: 8.54, is_anomaly: true },
  ],
  '/api/analytics/daily-insights/latest': {
    date: '2026-12-15',
    total_revenue: '1284.97',
    order_count: 1,
    anomaly_detected: false,
    anomaly_score: -0.08,
    summary_report: 'Revenue was steady yesterday.',
  },
};

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Serves LIVE plus per-test overrides; each value is a body or a (init) => Response.
const mockApi = (overrides = {}) => {
  const routes = { ...LIVE, ...overrides };
  const fetchMock = vi.fn(async (url, init) => {
    const path = new URL(url, 'http://localhost').pathname;
    if (!(path in routes)) return jsonResponse({ detail: 'Not Found' }, 404);
    const route = routes[path];
    return typeof route === 'function' ? route(init) : jsonResponse(route);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const offline = () => vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));

describe('App', () => {
  it('falls back to labelled sample data when the API is unreachable', async () => {
    offline();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Sales overview' })).toBeInTheDocument();
    expect(screen.getByText('Sample data')).toBeInTheDocument();
    expect(screen.getByText('$89,600.00')).toBeInTheDocument();
    expect(screen.getByTestId('flagged-days')).toHaveTextContent('2');
  });

  it('shows live figures computed from the API', async () => {
    mockApi();
    render(<App />);

    expect(await screen.findByText('Live data')).toBeInTheDocument();
    expect(screen.getByText('$60,000.00')).toBeInTheDocument(); // 40,000 + 20,000
    expect(screen.getByText('$600.00')).toBeInTheDocument(); // 60,000 / 100 orders
    expect(screen.getByTestId('flagged-days')).toHaveTextContent('1');
    expect(screen.getByText('Revenue was steady yesterday.')).toBeInTheDocument();
  });

  it('answers Ask AI from sample data when offline', async () => {
    offline();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Ask AI' }));
    await user.click(screen.getByRole('button', { name: 'Which region had the highest revenue?' }));
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveValue('Which region had the highest revenue?');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    const table = await screen.findByRole('table', {}, { timeout: 3000 });
    expect(within(table).getByRole('columnheader', { name: 'Revenue' })).toBeInTheDocument();
    expect(within(table).getByText('$14,250.00')).toBeInTheDocument();
  });

  it('renders a live Ask AI answer as a ledger slip', async () => {
    const fetchMock = mockApi({
      '/api/analytics/text-to-sql': () =>
        jsonResponse({
          question: 'revenue by region',
          sql: 'SELECT r.name AS region_name, SUM(oi.total_price) AS revenue FROM regions r GROUP BY r.name',
          results: [
            { region_name: 'East', revenue: 190265.68 },
            { region_name: 'North', revenue: 142238.02 },
          ],
          column_names: ['region_name', 'revenue'],
          insight: 'East leads regional revenue.',
          truncated: true,
        }),
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Ask AI' }));
    await user.type(screen.getByRole('textbox', { name: 'Question' }), 'revenue by region');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('East leads regional revenue.')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Region name' })).toBeInTheDocument();
    expect(screen.getByText('$190,265.68')).toBeInTheDocument();
    expect(screen.getByText(/Showing the first 2 rows/)).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('text-to-sql'));
    expect(JSON.parse(call[1].body)).toEqual({ question: 'revenue by region' });
  });

  it('shows the API error when a question is rejected', async () => {
    mockApi({
      '/api/analytics/text-to-sql': () => jsonResponse({ detail: 'SQL security check failed: Query contains forbidden keyword: DROP' }, 400),
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Ask AI' }));
    await user.type(screen.getByRole('textbox', { name: 'Question' }), 'drop the orders table');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText(/forbidden keyword: DROP/)).toHaveClass('error');
  });

  it('marks flagged days with the red margin tick on the daily report', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Daily report' }));
    expect(screen.getByRole('heading', { name: 'Daily report' })).toBeInTheDocument();
    const flagged = screen.getByRole('list', { name: 'Flagged days' });
    expect(within(flagged).getAllByRole('listitem')).toHaveLength(1);
    expect(within(flagged).getByRole('img', { name: 'Flagged' })).toBeInTheDocument();
    expect(screen.getByText('Within the normal range')).toBeInTheDocument();
  });

  it('uploads a CSV and reports what was imported', async () => {
    const fetchMock = mockApi({
      '/api/analytics/upload-csv': () => jsonResponse({ status: 'success', rows_imported: 2, orders_created: 1 }),
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Import CSV' }));
    const file = new File(['order_date\n2026-12-01\n'], 'sales.csv', { type: 'text/csv' });
    await user.upload(screen.getByTestId('csv-file-input'), file);
    expect(screen.getByText(/sales\.csv/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Import' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Imported 2 rows into 1 orders');
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('upload-csv'));
    expect(call[1].body.get('file').name).toBe('sales.csv');
  });

  it('does not pretend to import a CSV in sample-data mode', async () => {
    offline();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Import CSV' }));
    await user.upload(screen.getByTestId('csv-file-input'), new File(['x'], 'sales.csv', { type: 'text/csv' }));
    await user.click(screen.getByRole('button', { name: 'Import' }));

    expect(screen.getByRole('status')).toHaveTextContent('nothing was imported');
  });
});
