import { useCallback, useEffect, useState } from 'react';
import { DEMO_ONLY, apiUrl } from '../lib/api';
import {
  SAMPLE_ANOMALIES,
  SAMPLE_INSIGHT,
  SAMPLE_PRODUCTS,
  SAMPLE_REGIONS,
  SAMPLE_TRENDS,
} from '../data/sampleData';

// Loads every dashboard dataset from the API, or falls back to sample data
// when the backend is unreachable (or in the static demo build).
export function useDashboardData() {
  const [isOnline, setIsOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [regions, setRegions] = useState([]);
  const [products, setProducts] = useState([]);
  const [trends, setTrends] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [latestInsight, setLatestInsight] = useState(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      if (DEMO_ONLY) throw new Error('Static demo build: using sample data.');

      const health = await fetch(apiUrl('/api/health'));
      if (!health.ok) throw new Error('Server returned unhealthy status');
      setIsOnline(true);

      const [regionsRes, productsRes, trendsRes, anomaliesRes, insightRes] = await Promise.all([
        fetch(apiUrl('/api/analytics/revenue-by-region')),
        fetch(apiUrl('/api/analytics/top-products?limit=5')),
        fetch(apiUrl('/api/analytics/monthly-trends')),
        fetch(apiUrl('/api/analytics/anomalies')),
        fetch(apiUrl('/api/analytics/daily-insights/latest')),
      ]);
      if (regionsRes.ok) setRegions(await regionsRes.json());
      if (productsRes.ok) setProducts(await productsRes.json());
      if (trendsRes.ok) setTrends(await trendsRes.json());
      if (anomaliesRes.ok) setAnomalies(await anomaliesRes.json());
      if (insightRes.ok) setLatestInsight(await insightRes.json());
    } catch (err) {
      if (!DEMO_ONLY) console.warn('API unreachable, showing sample data.', err);
      setIsOnline(false);
      setRegions(SAMPLE_REGIONS);
      setProducts(SAMPLE_PRODUCTS);
      setTrends(SAMPLE_TRENDS);
      setAnomalies(SAMPLE_ANOMALIES);
      setLatestInsight(SAMPLE_INSIGHT);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const totalRevenue = trends.reduce((sum, item) => sum + (item.revenue || 0), 0);
  const totalOrders = trends.reduce((sum, item) => sum + (item.order_count || 0), 0);

  return {
    isOnline,
    loading,
    reload,
    regions,
    products,
    trends,
    anomalies,
    latestInsight,
    kpis: {
      totalRevenue,
      totalOrders,
      averageOrderValue: totalOrders > 0 ? totalRevenue / totalOrders : 0,
      flaggedDays: anomalies.filter((item) => item.is_anomaly).length,
      ordersPerMonth: trends.length ? totalOrders / trends.length : 0,
    },
  };
}
