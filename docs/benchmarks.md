# Benchmarks

All backend numbers come from [`backend/scripts/benchmark.py`](../backend/scripts/benchmark.py), which seeds a fresh database with fixed random seeds, starts the API with a single uvicorn worker and measures it over localhost HTTP. LLM calls are excluded: the script runs without API keys, so it measures the app's own work (validation, SQL, serialisation), not Gemini or OpenAI.

Re-run them yourself from the `backend` folder:

```bash
python scripts/benchmark.py                                             # SQLite
python scripts/benchmark.py --database-url postgresql://user:pass@localhost:5432/bench   # PostgreSQL (wipes that database)
```

Measured on 16 Dec 2026, Linux, 4 vCPU Intel Xeon @ 2.10 GHz, Python 3.11, PostgreSQL 15 in Docker. Timings vary by machine; the ratios between them are what carries over.

## Highlights

| Metric | Result |
| --- | --- |
| Analytics API latency (p50, PostgreSQL) | 3 to 19 ms per endpoint |
| Text-to-SQL pipeline without the LLM (p50) | 4.0 ms SQLite, 9.1 ms PostgreSQL |
| Throughput, one worker, 16 concurrent clients | about 300 to 400 requests/s, 0 errors |
| SQL safety validator | 22/22 unsafe queries blocked, 8/8 safe queries allowed, about 0.1 ms per check |
| Read-only execution with the validator bypassed | 5/5 write statements rejected by the database, 0 rows changed |
| Anomaly detection on injected spikes | 3/3 found, 0 false alarms (precision and recall 100%) |
| CSV import, 10,000 rows | 3,711 rows/s SQLite, 2,680 rows/s PostgreSQL, all-or-nothing |
| Lighthouse, live demo (desktop) | Performance 99, Accessibility 100, Best Practices 100, SEO 100 |
| Lighthouse, live demo (mobile) | Performance 91, Accessibility 100, Best Practices 100, SEO 100 |

## Optimisations found by benchmarking

| Change | Before | After |
| --- | --- | --- |
| `GET /api/orders?limit=100`: eager-load items and products instead of one query per order and item (N+1) | 50.2 ms p50, 105.3 ms p95 | 11.2 ms p50, 19.3 ms p95 (about 4.5× faster, SQLite) |
| CSV import: link new rows through relationships so inserts are batched at commit instead of a flush per order | 682 rows/s (PostgreSQL), 2,105 rows/s (SQLite) | 2,680 rows/s (3.9×), 3,711 rows/s (1.8×) |
| Live demo: load web fonts without blocking the first paint, add a meta description | Mobile Performance 86, SEO 90, LCP 3.2 s | Mobile Performance 91, SEO 100, LCP 2.6 s |


## SQLite: full results

Environment: Python 3.11.18, Linux x86_64, 4 CPUs, single uvicorn worker, sqlite. Run on 2026-12-16.

Dataset: 979 orders, 2,494 order items, 100 customers (365 days, seeded in 5.0 s). Daily report with anomaly scan generated in 17 ms (LLM excluded).

#### API latency (sequential, localhost HTTP)

| Endpoint | p50 | p95 | p99 | Requests |
| --- | --- | --- | --- | --- |
| `GET /api/analytics/revenue-by-region` | 3.1 ms | 4.2 ms | 6.0 ms | 200 |
| `GET /api/analytics/top-products?limit=5` | 3.8 ms | 4.9 ms | 6.2 ms | 200 |
| `GET /api/analytics/monthly-trends` | 2.4 ms | 3.3 ms | 3.7 ms | 200 |
| `GET /api/analytics/anomalies` | 17.2 ms | 21.8 ms | 24.0 ms | 200 |
| `GET /api/analytics/daily-insights/latest` | 2.3 ms | 2.8 ms | 3.2 ms | 200 |
| `GET /api/orders?limit=100` | 11.2 ms | 19.3 ms | 65.7 ms | 200 |
| `POST /api/analytics/text-to-sql (LLM excluded)` | 4.0 ms | 4.9 ms | 5.7 ms | 200 |

#### Throughput

358 requests/s on `GET /api/analytics/revenue-by-region` with 16 concurrent clients (2,000 requests, 0 errors).

#### SQL safety

- Validator blocked **22/22** unsafe queries and allowed **8/8** safe ones
- With the validator bypassed, the read-only transaction rejected **5/5** write statements (orders before/after: 979/979)
- Validation takes 104 µs per query (p50)

#### Anomaly detection

Z-score detector (threshold 2.0) over 365 days: flagged 3 days, **3/3** injected spikes found. Precision 100%, recall 100%.

#### CSV import

10,000 rows (1.1 MB) into 5,000 orders in 2.7 s (**3,711 rows/s**), validated and committed in one transaction.

## PostgreSQL: full results

Environment: Python 3.11.18, Linux x86_64, 4 CPUs, single uvicorn worker, postgresql. Run on 2026-12-16.

Dataset: 979 orders, 2,494 order items, 100 customers (365 days, seeded in 9.1 s). Daily report with anomaly scan generated in 24 ms (LLM excluded).

#### API latency (sequential, localhost HTTP)

| Endpoint | p50 | p95 | p99 | Requests |
| --- | --- | --- | --- | --- |
| `GET /api/analytics/revenue-by-region` | 6.1 ms | 8.7 ms | 9.4 ms | 200 |
| `GET /api/analytics/top-products?limit=5` | 8.4 ms | 9.6 ms | 10.8 ms | 200 |
| `GET /api/analytics/monthly-trends` | 3.7 ms | 4.4 ms | 4.7 ms | 200 |
| `GET /api/analytics/anomalies` | 19.2 ms | 23.5 ms | 27.4 ms | 200 |
| `GET /api/analytics/daily-insights/latest` | 2.9 ms | 3.6 ms | 4.6 ms | 200 |
| `GET /api/orders?limit=100` | 13.9 ms | 25.8 ms | 78.5 ms | 200 |
| `POST /api/analytics/text-to-sql (LLM excluded)` | 9.1 ms | 10.7 ms | 12.2 ms | 200 |

#### Throughput

309 requests/s on `GET /api/analytics/revenue-by-region` with 16 concurrent clients (2,000 requests, 0 errors).

#### SQL safety

- Validator blocked **22/22** unsafe queries and allowed **8/8** safe ones
- With the validator bypassed, the read-only transaction rejected **5/5** write statements (orders before/after: 979/979)
- Validation takes 107 µs per query (p50)

#### Anomaly detection

Z-score detector (threshold 2.0) over 365 days: flagged 3 days, **3/3** injected spikes found. Precision 100%, recall 100%.

#### CSV import

10,000 rows (1.1 MB) into 5,000 orders in 3.7 s (**2,680 rows/s**), validated and committed in one transaction.

## Frontend (Lighthouse)

Lighthouse 12 against the live demo on GitHub Pages, before and after the font-loading fix above.

| Preset | Performance | Accessibility | Best Practices | SEO | LCP | TBT |
| --- | --- | --- | --- | --- | --- | --- |
| Desktop, before | 99 | 100 | 100 | 90 | 0.9 s | 20 ms |
| Desktop, after | 99 | 100 | 100 | **100** | 0.9 s | 10 ms |
| Mobile (simulated slow 4G), before | 86 | 100 | 100 | 90 | 3.2 s | 250 ms |
| Mobile (simulated slow 4G), after | **91** | 100 | 100 | **100** | **2.6 s** | 230 ms |

Cumulative Layout Shift is 0 in every run.

The production JavaScript totals about 175 kB gzipped, split into cacheable chunks of at most 380 kB (109 kB gzipped for the charting library).
