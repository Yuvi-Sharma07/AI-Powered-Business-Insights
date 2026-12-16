// Sample data used when no backend is reachable (and by the static live demo).

export const SAMPLE_REGIONS = [
  { region: 'West', revenue: 14250 },
  { region: 'East', revenue: 11840 },
  { region: 'North', revenue: 9500 },
  { region: 'Central', revenue: 8700 },
  { region: 'South', revenue: 6200 },
];

export const SAMPLE_PRODUCTS = [
  { name: 'Standing Desk (Dual Motor)', category: 'Furniture', quantity_sold: 45, revenue: 20250 },
  { name: 'UltraView 27-inch Monitor', category: 'Electronics', quantity_sold: 58, revenue: 16819 },
  { name: 'Pro Wireless Headset', category: 'Electronics', quantity_sold: 90, revenue: 13499 },
  { name: 'Waterproof Windbreaker Jacket', category: 'Clothing', quantity_sold: 75, revenue: 9000 },
  { name: 'Ergonomic Office Chair', category: 'Furniture', quantity_sold: 40, revenue: 7999 },
];

export const SAMPLE_TRENDS = [
  { month: '2026-01', revenue: 8500, order_count: 48 },
  { month: '2026-02', revenue: 9800, order_count: 52 },
  { month: '2026-03', revenue: 12100, order_count: 65 },
  { month: '2026-04', revenue: 11500, order_count: 61 },
  { month: '2026-05', revenue: 14000, order_count: 78 },
  { month: '2026-06', revenue: 16500, order_count: 92 },
  { month: '2026-07', revenue: 17200, order_count: 95 },
];

export const SAMPLE_ANOMALIES = [
  { date: '2026-07-19', total_revenue: 1250.0, z_score: 0.1, is_anomaly: false },
  { date: '2026-07-15', total_revenue: 1420.5, z_score: 0.35, is_anomaly: false },
  { date: '2026-07-10', total_revenue: 11200.0, z_score: 3.84, is_anomaly: true },
  { date: '2026-07-05', total_revenue: 950.0, z_score: -0.12, is_anomaly: false },
  { date: '2026-06-20', total_revenue: 9800.0, z_score: 3.12, is_anomaly: true },
  { date: '2026-06-15', total_revenue: 1100.0, z_score: 0.05, is_anomaly: false },
];

export const SAMPLE_INSIGHT = {
  date: '2026-07-19',
  total_revenue: 1250.0,
  order_count: 5,
  anomaly_detected: false,
  anomaly_score: 0.1,
  summary_report:
    'Daily Sales Report: Yesterday saw steady performance with stable transaction volumes. Average Order Value remains healthy. No significant statistical revenue anomalies were detected in the recent period. We recommend focusing marketing outreach on products with higher profit margins to boost total overall yield.',
};

// Example questions offered in Ask AI.
export const SUGGESTIONS = [
  'What were our top 3 products by revenue?',
  'Which region had the highest revenue?',
  'Show monthly revenue and order count',
];

// Canned Ask AI answer for sample-data mode, picked by keywords in the question.
export const sampleAnswer = (question) => {
  const q = question.toLowerCase();
  if (q.includes('product')) {
    return {
      content:
        'The Standing Desk (Dual Motor) leads with $20,250.00 in revenue, followed by the UltraView monitor and the Pro Wireless Headset.',
      sql: 'SELECT name, category, revenue FROM products ORDER BY revenue DESC LIMIT 5;',
      results: SAMPLE_PRODUCTS,
      columns: ['name', 'category', 'revenue'],
    };
  }
  if (q.includes('region')) {
    return {
      content: 'West has the highest revenue, followed by East. Together they bring in just over half of all sales.',
      sql: 'SELECT r.name AS region, SUM(oi.total_price) AS revenue FROM regions r ... GROUP BY r.name ORDER BY revenue DESC;',
      results: SAMPLE_REGIONS,
      columns: ['region', 'revenue'],
    };
  }
  if (q.includes('trend') || q.includes('month')) {
    return {
      content: 'Revenue grew most months this year and peaked in July at $17,200.00.',
      sql: "SELECT strftime('%Y-%m', order_date) AS month, SUM(total_amount) AS revenue FROM orders GROUP BY month;",
      results: SAMPLE_TRENDS,
      columns: ['month', 'revenue', 'order_count'],
    };
  }
  return {
    content: 'This is sample data. Run the full app with an API key to get live answers. Here are the top products:',
    sql: 'SELECT name, category, revenue FROM products ORDER BY revenue DESC LIMIT 3;',
    results: SAMPLE_PRODUCTS.slice(0, 3),
    columns: ['name', 'category', 'revenue'],
  };
};
