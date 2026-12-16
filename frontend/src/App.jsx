import React, { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  MessageSquare,
  FileText,
  Upload,
  RefreshCw,
  Send,
  ChevronRight,
  ArrowRight,
  Check,
  CircleCheck,
  FileSpreadsheet
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Line,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import './App.css';

// Empty by default: requests go to relative /api/... paths, which the Vite dev
// server (vite.config.js) and nginx (nginx.conf) proxy to the backend.
// Set VITE_API_BASE_URL at build time to call a backend on another origin.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

// Static demo builds (e.g. the GitHub Pages live demo) have no backend: they
// skip API calls and run entirely on the built-in sample data.
const DEMO_ONLY = import.meta.env.VITE_DEMO_MODE === 'true';

// Extracts a readable error message from a failed API response, including
// non-JSON bodies (e.g. a proxy error page) and FastAPI validation errors.
const readErrorDetail = async (response, fallback) => {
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

// Chart colours mirror the CSS tokens (SVG attributes need literal values).
const CHART = {
  accent: '#1f6b4f',
  neutral: ['#56524b', '#86817a', '#b0aba2', '#d6d2ca'],
  bar: '#e6e3dc',
  grid: 'rgba(28, 27, 25, 0.06)',
};
const AXIS_TICK = { fill: '#6f6b63', fontSize: 12, fontFamily: 'IBM Plex Mono, ui-monospace, monospace' };

const SUGGESTIONS = [
  'What were our top 3 products by revenue?',
  'Which region had the highest revenue?',
  'Show monthly revenue and order count',
];

// Columns whose numbers are amounts of money in text-to-SQL results.
const MONEY_COLUMN = /(revenue|price|amount|sales|spent|aov|value)/i;

const money = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const count = (value) => Number(value || 0).toLocaleString('en-US');
const compactNumber = (value) => Number(value).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const compactMoney = (value) => `$${compactNumber(value)}`;
const parseDay = (iso) => new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
const formatDay = (iso) =>
  parseDay(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const formatMonth = (ym, withYear = false) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
const humanize = (column) => {
  const text = String(column).replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const formatCell = (column, value) => {
  if (typeof value === 'number') {
    return MONEY_COLUMN.test(column) ? money(value) : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  return value === null || value === undefined ? '—' : String(value);
};

// Flat ledger mark: a page with ruled lines, in the accent ink.
const BrandMark = () => (
  <svg className="brand-mark" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="2" y="2" width="20" height="20" rx="5" fill="#1f6b4f" />
    <path d="M7 8.5h10M7 12h10M7 15.5h6" stroke="#ffffff" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

// Signature: an accountant's red margin tick beside flagged figures.
const Tick = ({ label }) => (
  <span className="tick" role="img" aria-label={label} title={label}>
    <Check />
  </span>
);

const DayRow = ({ day }) => (
  <li className={`day-row ${day.is_anomaly ? 'flagged' : ''}`}>
    {day.is_anomaly ? <Tick label="Flagged" /> : <span />}
    <span>
      <span className="day-date">{formatDay(day.date)}</span>
      <span className="day-z">z {Number(day.z_score).toFixed(2)}</span>
    </span>
    <span className="day-value">{money(day.total_revenue)}</span>
  </li>
);

const TrendTooltip = ({ active, payload }) => {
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
};

// Local mock data fallbacks for standalone/offline running
const MOCK_REGIONS = [
  { region: 'West', revenue: 14250 },
  { region: 'East', revenue: 11840 },
  { region: 'North', revenue: 9500 },
  { region: 'Central', revenue: 8700 },
  { region: 'South', revenue: 6200 }
];

const MOCK_PRODUCTS = [
  { name: 'Standing Desk (Dual Motor)', category: 'Furniture', quantity_sold: 45, revenue: 20250 },
  { name: 'UltraView 27-inch Monitor', category: 'Electronics', quantity_sold: 58, revenue: 16819 },
  { name: 'Pro Wireless Headset', category: 'Electronics', quantity_sold: 90, revenue: 13499 },
  { name: 'Waterproof Windbreaker Jacket', category: 'Clothing', quantity_sold: 75, revenue: 9000 },
  { name: 'Ergonomic Office Chair', category: 'Furniture', quantity_sold: 40, revenue: 7999 }
];

const MOCK_TRENDS = [
  { month: '2026-01', revenue: 8500, order_count: 48 },
  { month: '2026-02', revenue: 9800, order_count: 52 },
  { month: '2026-03', revenue: 12100, order_count: 65 },
  { month: '2026-04', revenue: 11500, order_count: 61 },
  { month: '2026-05', revenue: 14000, order_count: 78 },
  { month: '2026-06', revenue: 16500, order_count: 92 },
  { month: '2026-07', revenue: 17200, order_count: 95 }
];

const MOCK_ANOMALIES = [
  { date: '2026-07-19', total_revenue: 1250.0, z_score: 0.1, is_anomaly: false },
  { date: '2026-07-15', total_revenue: 1420.5, z_score: 0.35, is_anomaly: false },
  { date: '2026-07-10', total_revenue: 11200.0, z_score: 3.84, is_anomaly: true },
  { date: '2026-07-05', total_revenue: 950.0, z_score: -0.12, is_anomaly: false },
  { date: '2026-06-20', total_revenue: 9800.0, z_score: 3.12, is_anomaly: true },
  { date: '2026-06-15', total_revenue: 1100.0, z_score: 0.05, is_anomaly: false }
];

const MOCK_INSIGHT = {
  date: '2026-07-19',
  total_revenue: 1250.00,
  order_count: 5,
  anomaly_detected: false,
  anomaly_score: 0.1,
  summary_report: `Daily Sales Report: Yesterday saw steady performance with stable transaction volumes. Average Order Value remains healthy. No significant statistical revenue anomalies were detected in the recent period. We recommend focusing marketing outreach on products with higher profit margins to boost total overall yield.`
};

function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isOnline, setIsOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  
  // Dashboard states
  const [regionsData, setRegionsData] = useState([]);
  const [productsData, setProductsData] = useState([]);
  const [trendsData, setTrendsData] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [latestInsight, setLatestInsight] = useState(null);

  // Chat states
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    {
      role: 'system',
      intro: true,
      content: 'Ask about revenue, products, regions or orders. For example:'
    }
  ]);

  // CSV upload states
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState(null);
  const [dragging, setDragging] = useState(false);

  const chatLogRef = useRef(null);
  const chatInputRef = useRef(null);

  // Keep the newest answer in view
  useEffect(() => {
    const log = chatLogRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [chatMessages, chatLoading]);

  // Check health and load data
  const loadDashboardData = async () => {
    setLoading(true);
    try {
      if (DEMO_ONLY) throw new Error('Static demo build: using sample data.');

      // Test server connection
      const healthRes = await fetch(`${API_BASE_URL}/api/health`);
      if (healthRes.ok) {
        setIsOnline(true);
        
        // Fetch metrics in parallel
        const [regionsRes, productsRes, trendsRes, anomaliesRes, insightRes] = await Promise.all([
          fetch(`${API_BASE_URL}/api/analytics/revenue-by-region`),
          fetch(`${API_BASE_URL}/api/analytics/top-products?limit=5`),
          fetch(`${API_BASE_URL}/api/analytics/monthly-trends`),
          fetch(`${API_BASE_URL}/api/analytics/anomalies`),
          fetch(`${API_BASE_URL}/api/analytics/daily-insights/latest`)
        ]);

        if (regionsRes.ok) setRegionsData(await regionsRes.json());
        if (productsRes.ok) setProductsData(await productsRes.json());
        if (trendsRes.ok) setTrendsData(await trendsRes.json());
        if (anomaliesRes.ok) setAnomalies(await anomaliesRes.json());
        if (insightRes.ok) setLatestInsight(await insightRes.json());
      } else {
        throw new Error('Server returned unhealthy status');
      }
    } catch (err) {
      console.warn('API backend unreachable. Operating in Demo Mode with mock data fallbacks.', err);
      setIsOnline(false);
      
      // Load fallback data
      setRegionsData(MOCK_REGIONS);
      setProductsData(MOCK_PRODUCTS);
      setTrendsData(MOCK_TRENDS);
      setAnomalies(MOCK_ANOMALIES);
      setLatestInsight(MOCK_INSIGHT);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  // Compute standard KPIs
  const totalRevenue = trendsData.reduce((sum, item) => sum + (item.revenue || 0), 0);
  const totalOrders = trendsData.reduce((sum, item) => sum + (item.order_count || 0), 0);
  const averageOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
  const activeAnomaliesCount = anomalies.filter(item => item.is_anomaly).length;

  // Ask AI handler
  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const userQuestion = chatInput;
    setChatInput('');
    setChatLoading(true);

    // Append user message
    setChatMessages(prev => [...prev, { role: 'user', content: userQuestion }]);

    try {
      if (DEMO_ONLY) throw new Error('Static demo build');
      const response = await fetch(`${API_BASE_URL}/api/analytics/text-to-sql`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: userQuestion })
      });

      if (!response.ok) {
        throw new Error(await readErrorDetail(response, 'Failed to process natural language query.'));
      }

      const data = await response.json();
      
      // Append AI response
      setChatMessages(prev => [...prev, {
        role: 'system',
        content: data.insight || 'Query completed successfully.',
        sql: data.sql,
        results: data.results,
        columns: data.column_names,
        truncated: data.truncated
      }]);
    } catch (err) {
      if (!DEMO_ONLY) console.error(err);
      
      // Demo mock responses if backend is offline
      if (!isOnline) {
        setTimeout(() => {
          let demoResponse = {
            role: 'system',
            content: 'Demo Mode: Configure API Key to generate business narrative reports.',
            sql: 'SELECT * FROM products LIMIT 5;',
            results: MOCK_PRODUCTS.slice(0, 3),
            columns: ['name', 'category', 'revenue']
          };

          const qLower = userQuestion.toLowerCase();
          if (qLower.includes('product')) {
            demoResponse = {
              role: 'system',
              content: 'Our top performing product is the Standing Desk (Dual Motor) yielding $20,250.00 in revenue. Other high performers are screens and audio sets.',
              sql: 'SELECT name, category, revenue FROM products ORDER BY revenue DESC LIMIT 5;',
              results: MOCK_PRODUCTS,
              columns: ['name', 'category', 'revenue']
            };
          } else if (qLower.includes('region')) {
            demoResponse = {
              role: 'system',
              content: 'The West region dominates regional revenue share, followed closely by the East region, together driving over 50% of aggregate sales.',
              sql: 'SELECT r.name, SUM(oi.total_price) as revenue FROM regions r GROUP BY r.name;',
              results: MOCK_REGIONS,
              columns: ['region', 'revenue']
            };
          } else if (qLower.includes('trend') || qLower.includes('monthly')) {
            demoResponse = {
              role: 'system',
              content: 'Sales show steady growth month over month, hitting a peak in the most recent month at $17,200.00.',
              sql: 'SELECT month, revenue FROM orders GROUP BY month;',
              results: MOCK_TRENDS,
              columns: ['month', 'revenue']
            };
          }

          setChatMessages(prev => [...prev, demoResponse]);
          setChatLoading(false);
        }, 1000);
        return;
      }

      setChatMessages(prev => [...prev, {
        role: 'system',
        content: err.message,
        error: true
      }]);
    } finally {
      if (isOnline) setChatLoading(false);
    }
  };

  const handleUploadCSV = async (e) => {
    e.preventDefault();
    if (!selectedFile) return;

    setUploadLoading(true);
    setUploadStatus(null);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      if (DEMO_ONLY) throw new Error('Static demo build');
      const response = await fetch(`${API_BASE_URL}/api/analytics/upload-csv`, {
        method: 'POST',
        body: formData
      });

      if (!response.ok) {
        throw new Error(await readErrorDetail(response, 'Failed to upload CSV file.'));
      }

      const data = await response.json();
      setUploadStatus({
        type: 'success',
        message: `Imported ${count(data.rows_imported)} rows into ${count(data.orders_created)} orders. Updating the dashboard`
      });
      setSelectedFile(null);
      
      setTimeout(async () => {
        await loadDashboardData();
        setActiveTab('dashboard');
        setUploadStatus(null);
      }, 2500);

    } catch (err) {
      if (!DEMO_ONLY) console.error(err);
      
      if (!isOnline) {
        setTimeout(() => {
          setUploadStatus({
            type: 'success',
            message: 'Sample data mode: the file was checked in the browser only and nothing was imported'
          });
          setSelectedFile(null);
          setUploadLoading(false);
          setTimeout(() => {
            setActiveTab('dashboard');
            setUploadStatus(null);
          }, 2000);
        }, 1500);
        return;
      }

      setUploadStatus({
        type: 'error',
        message: err.message
      });
    } finally {
      if (isOnline) setUploadLoading(false);
    }
  };

  // Inline chart for a text-to-SQL answer: first text column against first number column
  const renderInlineChatChart = (results, columns) => {
    if (!results || results.length < 2) return null;

    const keys = columns && columns.length ? columns : Object.keys(results[0]);
    let xKey = null;
    let yKey = null;
    for (const key of keys) {
      const sample = results[0][key];
      if (typeof sample === 'number' && !yKey) yKey = key;
      else if (typeof sample === 'string' && !xKey) xKey = key;
    }
    if (!xKey || !yKey) return null;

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
  };

  const pageCopy = {
    dashboard: {
      title: 'Sales overview',
      subtitle: 'Revenue and orders from completed sales',
    },
    'ask-ai': {
      title: 'Ask a question',
      subtitle: 'Write it in plain English. Pulse turns it into a read-only SQL query, runs it and explains the result',
    },
    insight: {
      title: 'Daily report',
      subtitle: latestInsight ? `Summary for ${formatDay(latestInsight.date)}` : 'Written automatically every morning at 01:00',
    },
    upload: {
      title: 'Import sales data',
      subtitle: 'Add orders from a CSV export and rebuild the dashboard',
    },
  }[activeTab];

  const period = trendsData.length
    ? `${formatMonth(trendsData[0].month, true)} – ${formatMonth(trendsData[trendsData.length - 1].month, true)}`
    : null;

  const sortedRegions = [...regionsData].sort((a, b) => b.revenue - a.revenue);
  const regionTotal = sortedRegions.reduce((sum, r) => sum + (r.revenue || 0), 0);
  const regionColor = (index) => (index === 0 ? CHART.accent : CHART.neutral[Math.min(index - 1, CHART.neutral.length - 1)]);
  const topProductRevenue = productsData.reduce((max, p) => Math.max(max, p.revenue || 0), 0);
  const flaggedDays = [...anomalies].filter((d) => d.is_anomaly).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const recentDays = [...anomalies].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 7);
  const lastTrendIndex = trendsData.length - 1;
  const monthsCount = trendsData.length || 1;

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'ask-ai', label: 'Ask AI', icon: MessageSquare },
    { id: 'insight', label: 'Daily report', icon: FileText },
    { id: 'upload', label: 'Import CSV', icon: Upload },
  ];

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <BrandMark />
          <span className="brand-name">Pulse Analytics</span>
        </div>

        <nav className="nav" aria-label="Main">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${activeTab === id ? 'active' : ''}`}
              aria-current={activeTab === id ? 'page' : undefined}
              onClick={() => setActiveTab(id)}
            >
              <Icon strokeWidth={1.5} />
              {label}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="status">
            <span className={`status-dot ${isOnline ? 'live' : ''}`} />
            <span className="status-label">{isOnline ? 'Live data' : 'Sample data'}</span>
          </div>
          <button type="button" className="text-button" onClick={loadDashboardData}>
            <RefreshCw strokeWidth={1.5} />
            Refresh
          </button>
        </div>
      </aside>

      <main className="main">
        {loading ? (
          <div className="loading">
            <div className="spinner" />
            <span>Loading sales data</span>
          </div>
        ) : (
          <div className="page" key={activeTab}>
            <header className="page-header">
              <div>
                <h1>{pageCopy.title}</h1>
                <p>{pageCopy.subtitle}</p>
              </div>
              {activeTab === 'dashboard' && period && <span className="meta">{period}</span>}
            </header>

            {/* DASHBOARD */}
            {activeTab === 'dashboard' && (
              <>
                <div className="kpi-grid">
                  <div className="card kpi">
                    <div className="kpi-label">Revenue</div>
                    <div className="kpi-value">{money(totalRevenue)}</div>
                    <div className="kpi-note">Completed orders</div>
                  </div>
                  <div className="card kpi">
                    <div className="kpi-label">Orders</div>
                    <div className="kpi-value">{count(totalOrders)}</div>
                    <div className="kpi-note">{count(Math.round(totalOrders / monthsCount))} a month on average</div>
                  </div>
                  <div className="card kpi">
                    <div className="kpi-label">Average order value</div>
                    <div className="kpi-value">{money(averageOrderValue)}</div>
                    <div className="kpi-note">Revenue per completed order</div>
                  </div>
                  <div className="card kpi">
                    <div className="kpi-label">
                      {activeAnomaliesCount > 0 && <Tick label="Flagged" />}
                      Flagged days
                    </div>
                    <div className={`kpi-value ${activeAnomaliesCount > 0 ? 'flagged' : ''}`}>{count(activeAnomaliesCount)}</div>
                    <div className="kpi-note">Daily revenue beyond ±2 standard deviations</div>
                  </div>
                </div>

                {latestInsight && (
                  <section className="card report-teaser">
                    <span className="meta">Daily report · {formatDay(latestInsight.date)}</span>
                    <p>{latestInsight.summary_report}</p>
                    <button type="button" className="link-button" onClick={() => setActiveTab('insight')}>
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
                        <span className="legend-key"><span className="legend-line" />Revenue</span>
                        <span className="legend-key"><span className="legend-bar" />Orders</span>
                      </div>
                    </div>
                    <div className="card-body">
                      {trendsData.length ? (
                        <div className="main-chart">
                          <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={trendsData} margin={{ top: 12, right: 0, bottom: 0, left: 0 }}>
                              <CartesianGrid vertical={false} stroke={CHART.grid} />
                              <XAxis
                                dataKey="month"
                                tick={AXIS_TICK}
                                tickLine={false}
                                axisLine={{ stroke: CHART.grid }}
                                tickFormatter={(m, i) => formatMonth(m, i === 0 || String(m).endsWith('-01'))}
                                minTickGap={8}
                              />
                              <YAxis
                                yAxisId="revenue"
                                tick={AXIS_TICK}
                                tickLine={false}
                                axisLine={false}
                                width={56}
                                tickFormatter={compactMoney}
                              />
                              <YAxis
                                yAxisId="orders"
                                orientation="right"
                                tick={AXIS_TICK}
                                tickLine={false}
                                axisLine={false}
                                width={40}
                              />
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
                      {productsData.length ? (
                        <ol className="rank-list">
                          {productsData.map((p, i) => (
                            <li className="rank-row" key={p.name}>
                              <span className="rank-index">{i + 1}</span>
                              <span className="rank-name" title={p.name}>{p.name}</span>
                              <span className="rank-value">{money(p.revenue)}</span>
                              <span className="rank-sub">{p.category} · {count(p.quantity_sold)} sold</span>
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
            )}

            {/* ASK AI */}
            {activeTab === 'ask-ai' && (
              <section className="card chat">
                <div className="chat-log" ref={chatLogRef}>
                  {chatMessages.map((msg, index) =>
                    msg.role === 'user' ? (
                      <div key={index} className="msg user">{msg.content}</div>
                    ) : (
                      <div key={index} className="msg">
                        <span className="msg-author">Pulse</span>
                        <div className={`msg-text ${msg.error ? 'error' : ''}`}>{msg.content}</div>

                        {msg.intro && (
                          <div className="suggestions">
                            {SUGGESTIONS.map((s) => (
                              <button
                                key={s}
                                type="button"
                                className="suggestion"
                                onClick={() => {
                                  setChatInput(s);
                                  chatInputRef.current?.focus();
                                }}
                              >
                                {s}
                              </button>
                            ))}
                          </div>
                        )}

                        {(msg.sql || (msg.results && msg.results.length > 0)) && (
                          <div className="slip">
                            {msg.sql && (
                              <details className="slip-sql">
                                <summary>
                                  <ChevronRight strokeWidth={1.5} />
                                  SQL query
                                </summary>
                                <pre><code>{msg.sql}</code></pre>
                              </details>
                            )}

                            {msg.results && msg.results.length > 0 && (
                              <>
                                <div className="slip-table-wrap">
                                  <table className="slip-table">
                                    <thead>
                                      <tr>
                                        {msg.columns.map((col) => (
                                          <th key={col} className={typeof msg.results[0][col] === 'number' ? 'num' : ''}>
                                            {humanize(col)}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {msg.results.map((row, rIdx) => (
                                        <tr key={rIdx}>
                                          {msg.columns.map((col) => (
                                            <td key={col} className={typeof row[col] === 'number' ? 'num' : ''}>
                                              {formatCell(col, row[col])}
                                            </td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                                {msg.truncated && (
                                  <p className="slip-note">
                                    Showing the first {count(msg.results.length)} rows. Ask a narrower question to see the rest
                                  </p>
                                )}
                                {renderInlineChatChart(msg.results, msg.columns)}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  )}

                  {chatLoading && (
                    <div className="msg">
                      <span className="msg-author">Pulse</span>
                      <div className="thinking">
                        <div className="spinner" />
                        Writing and running the query
                      </div>
                    </div>
                  )}
                </div>

                <form className="composer" onSubmit={handleSendMessage}>
                  <input
                    ref={chatInputRef}
                    type="text"
                    className="input"
                    placeholder="Ask a question about your sales"
                    aria-label="Question"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    disabled={chatLoading}
                  />
                  <button type="submit" className="button primary icon-only" aria-label="Send" disabled={!chatInput.trim() || chatLoading}>
                    <Send strokeWidth={1.5} />
                  </button>
                </form>
              </section>
            )}

            {/* DAILY REPORT */}
            {activeTab === 'insight' && (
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
                        <dd>{money(latestInsight.order_count > 0 ? Number(latestInsight.total_revenue) / latestInsight.order_count : 0)}</dd>
                        <dt>Z-score</dt>
                        <dd>{Number(latestInsight.anomaly_score).toFixed(2)}</dd>
                      </dl>

                      <h2 className="section-label">Outlier check</h2>
                      {latestInsight.anomaly_detected ? (
                        <div className="verdict flagged">
                          <Tick label="Flagged" />
                          <div>
                            <div className="verdict-title">Revenue outlier</div>
                            <div className="verdict-body">
                              Z-score {Number(latestInsight.anomaly_score).toFixed(2)} is beyond the ±2.0 threshold
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="verdict">
                          <CircleCheck className="verdict-ok" strokeWidth={1.75} />
                          <div>
                            <div className="verdict-title">Within the normal range</div>
                            <div className="verdict-body">
                              Z-score {Number(latestInsight.anomaly_score).toFixed(2)}, threshold ±2.0
                            </div>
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
                        <ul className="day-list">
                          {flaggedDays.slice(0, 8).map((d) => (
                            <DayRow key={`f-${d.date}`} day={d} />
                          ))}
                        </ul>
                      </>
                    )}
                    <h3 className="subhead">Last 7 days</h3>
                    {recentDays.length ? (
                      <ul className="day-list">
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
            )}

            {/* IMPORT CSV */}
            {activeTab === 'upload' && (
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

                <form onSubmit={handleUploadCSV}>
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
                      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                        setSelectedFile(e.dataTransfer.files[0]);
                      }
                    }}
                  >
                    <Upload strokeWidth={1.5} />
                    <span>
                      <strong>Choose a CSV file</strong> or drop it here
                    </span>
                    <span className="dropzone-hint">.csv files only</span>
                    {selectedFile && (
                      <span className="file-chip">
                        <FileSpreadsheet strokeWidth={1.5} />
                        {selectedFile.name} · {count(Math.max(1, Math.round(selectedFile.size / 1024)))} KB
                      </span>
                    )}
                  </label>
                  <input
                    type="file"
                    accept=".csv"
                    id="csv-file-input"
                    hidden
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setSelectedFile(e.target.files[0]);
                      }
                    }}
                  />

                  {uploadStatus && <div className={`notice ${uploadStatus.type}`}>{uploadStatus.message}</div>}

                  <div className="actions">
                    {selectedFile && (
                      <button type="button" className="button secondary" onClick={() => setSelectedFile(null)}>
                        Clear
                      </button>
                    )}
                    <button type="submit" className="button primary" disabled={!selectedFile || uploadLoading}>
                      {uploadLoading ? <div className="spinner" /> : <Upload strokeWidth={1.5} />}
                      {uploadLoading ? 'Importing' : 'Import'}
                    </button>
                  </div>
                </form>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
