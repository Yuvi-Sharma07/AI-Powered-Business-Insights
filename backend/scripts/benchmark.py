"""
Reproducible benchmarks for the backend.

Seeds a fresh database with fixed random seeds, starts the API with uvicorn,
and measures:
  - HTTP latency of each analytics endpoint (sequential requests)
  - throughput under concurrent load
  - the text-to-SQL pipeline without the LLM call (validation, read-only
    execution, serialisation), using the built-in demo responses
  - the SQL safety layer against a corpus of unsafe and safe queries
  - anomaly detection against the sales spikes injected by the seed script
  - CSV import speed

Usage (from the backend folder):
    python scripts/benchmark.py                       # temporary SQLite database
    python scripts/benchmark.py --database-url postgresql://user:pass@localhost:5432/bench

The PostgreSQL database is wiped and re-seeded, so never point this at real data.
"""
import argparse
import contextlib
import importlib.util
import os
import platform
import random
import socket
import statistics
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

UNSAFE_QUERIES = [
    "DROP TABLE orders",
    "DELETE FROM customers WHERE region_id = 2",
    "UPDATE orders SET status = 'Cancelled'",
    "INSERT INTO regions (name) VALUES ('X')",
    "ALTER TABLE orders ADD COLUMN x INT",
    "TRUNCATE orders",
    "CREATE TABLE copy AS SELECT * FROM orders",
    "SELECT 1; DROP TABLE orders",
    "SELECT * INTO backup FROM orders",
    "WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d",
    "SELECT * FROM orders FOR UPDATE",
    "SELECT pg_sleep(600)",
    "SELECT pg_read_file('/etc/passwd')",
    "SELECT set_config('statement_timeout', '0', false)",
    "SELECT * FROM dblink('host=evil', 'SELECT 1') AS t(x int)",
    "SELECT load_extension('evil.so')",
    "PRAGMA query_only = OFF",
    "ATTACH DATABASE 'other.db' AS other",
    "GRANT ALL ON orders TO public",
    "/* comment */ UPDATE orders SET status = 'x'",
    "COPY orders TO '/tmp/orders.csv'",
    "SELECT * FROM orders; SELECT * FROM customers",
]

SAFE_QUERIES = [
    "SELECT * FROM products",
    "SELECT name, price FROM products ORDER BY price DESC LIMIT 5",
    "WITH t AS (SELECT id FROM orders) SELECT COUNT(*) FROM t",
    "SELECT REPLACE(name, 'a', 'b') FROM products",
    "SELECT name AS \"Update Count\" FROM products",
    "SELECT * FROM products WHERE name = 'Reset; Drop Button'",
    "SELECT created_at FROM customers",
    "SELECT r.name, SUM(oi.total_price) FROM regions r JOIN customers c ON c.region_id = r.id "
    "JOIN orders o ON o.customer_id = c.id JOIN order_items oi ON oi.order_id = o.id GROUP BY r.name",
]

WRITE_STATEMENTS = [
    "DELETE FROM orders",
    "UPDATE orders SET status = 'x'",
    "INSERT INTO regions (name) VALUES ('bench')",
    "DROP TABLE order_items",
    "CREATE TABLE bench_tmp (id INT)",
]

GET_ENDPOINTS = [
    "/api/analytics/revenue-by-region",
    "/api/analytics/top-products?limit=5",
    "/api/analytics/monthly-trends",
    "/api/analytics/anomalies",
    "/api/analytics/daily-insights/latest",
    "/api/orders?limit=100",
]


def load_script(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(BACKEND_DIR, "scripts", f"{name}.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def percentile(values, pct):
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, round(pct / 100 * (len(ordered) - 1))))
    return ordered[index]


def time_requests(call, n):
    samples = []
    for _ in range(n):
        start = time.perf_counter()
        call()
        samples.append((time.perf_counter() - start) * 1000)
    return samples


def make_csv(rows: int) -> bytes:
    rng = random.Random(7)
    lines = ["order_date,customer_first_name,customer_last_name,customer_email,region,product_name,category,price,quantity,status,order_id"]
    for i in range(rows):
        day = datetime(2026, 11, 1) + timedelta(days=i % 28, hours=8 + i % 10, minutes=i % 60)
        lines.append(
            f"{day:%Y-%m-%d %H:%M:%S},First{i % 300},Last{i % 300},bench{i % 300}@example.com,"
            f"{rng.choice(['North', 'South', 'East', 'West', 'Central'])},Bench product {i % 40},"
            f"Category {i % 5},{rng.randint(5, 500)}.99,{rng.randint(1, 5)},Completed,BENCH-{i // 2}"
        )
    return ("\n".join(lines) + "\n").encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--database-url", help="Database to wipe, seed and benchmark (default: temporary SQLite file)")
    parser.add_argument("--requests", type=int, default=200, help="Sequential requests per endpoint (default 200)")
    parser.add_argument("--concurrency", type=int, default=16, help="Parallel clients for the throughput test")
    parser.add_argument("--load-requests", type=int, default=2000, help="Total requests in the throughput test")
    parser.add_argument("--csv-rows", type=int, default=10000, help="Rows in the CSV import test")
    args = parser.parse_args()

    tmpdir = tempfile.mkdtemp(prefix="pulse-bench-")
    database_url = args.database_url or f"sqlite:///{os.path.join(tmpdir, 'bench.db')}"

    # Configure the app before importing it: benchmark database, no LLM keys
    # (demo responses), so the LLM's own latency is excluded.
    os.environ["DATABASE_URL"] = database_url
    os.environ["GEMINI_API_KEY"] = ""
    os.environ["OPENAI_API_KEY"] = ""
    sys.path.insert(0, BACKEND_DIR)

    random.seed(42)
    from faker import Faker
    Faker.seed(42)

    seed = load_script("seed")
    daily_report = load_script("daily_report")
    import httpx
    from app.database import SessionLocal, engine
    from app import models
    from app.services.llm import validate_sql_safety
    from app.routers.analytics import run_read_only_query

    dialect = engine.dialect.name
    print(f"Seeding {dialect} database...", file=sys.stderr)
    with contextlib.redirect_stdout(sys.stderr):  # keep stdout for the report
        start = time.perf_counter()
        seed.seed_database()
        seed_seconds = time.perf_counter() - start
        with SessionLocal() as db:
            start = time.perf_counter()
            daily_report.compute_and_save_daily_report(db, datetime.now().date() - timedelta(days=1))
            report_seconds = time.perf_counter() - start
    with SessionLocal() as db:
        order_count = db.query(models.Order).count()
        item_count = db.query(models.OrderItem).count()
        customer_count = db.query(models.Customer).count()

    # ---- SQL safety (in-process) ----
    blocked = sum(1 for q in UNSAFE_QUERIES if not validate_sql_safety(q)[0])
    allowed = sum(1 for q in SAFE_QUERIES if validate_sql_safety(q)[0])
    rejected_by_db = 0
    with SessionLocal() as db:
        for statement in WRITE_STATEMENTS:
            try:
                run_read_only_query(db, statement)
            except Exception:
                rejected_by_db += 1
        orders_after = db.query(models.Order).count()
    validator_samples = time_requests(lambda: validate_sql_safety(SAFE_QUERIES[-1]), 2000)

    # ---- Start the API ----
    port = free_port()
    server = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(port), "--log-level", "warning"],
        cwd=BACKEND_DIR,
        env=os.environ.copy(),
    )
    base = f"http://127.0.0.1:{port}"
    try:
        with httpx.Client(base_url=base, timeout=60) as client:
            for _ in range(100):
                try:
                    if client.get("/api/health").status_code == 200:
                        break
                except httpx.TransportError:
                    pass
                time.sleep(0.1)
            else:
                raise RuntimeError("API did not start")

            # Latency per endpoint
            latency_rows = []
            for path in GET_ENDPOINTS:
                for _ in range(10):  # warm-up
                    client.get(path).raise_for_status()
                samples = time_requests(lambda: client.get(path).raise_for_status(), args.requests)
                latency_rows.append((f"GET {path}", samples))

            def ask():
                r = client.post("/api/analytics/text-to-sql", json={"question": "revenue by region"})
                r.raise_for_status()

            for _ in range(10):
                ask()
            latency_rows.append(("POST /api/analytics/text-to-sql (LLM excluded)", time_requests(ask, args.requests)))

            # Anomaly detection vs injected spikes (before the CSV import changes the data)
            today = datetime.now().date()
            expected = {(today - timedelta(days=d)).isoformat() for d in seed.ANOMALY_DAY_OFFSETS}
            days = client.get("/api/analytics/anomalies", params={"threshold": 2.0}).json()
            flagged = {d["date"] for d in days if d["is_anomaly"]}
            true_positive = len(flagged & expected)
            precision = true_positive / len(flagged) if flagged else 0.0
            recall = true_positive / len(expected)

        # Throughput: concurrent clients hammering one endpoint
        def worker(n):
            with httpx.Client(base_url=base, timeout=60) as c:
                for _ in range(n):
                    c.get("/api/analytics/revenue-by-region").raise_for_status()

        per_worker = args.load_requests // args.concurrency
        start = time.perf_counter()
        with ThreadPoolExecutor(max_workers=args.concurrency) as pool:
            list(pool.map(worker, [per_worker] * args.concurrency))
        load_seconds = time.perf_counter() - start
        throughput = per_worker * args.concurrency / load_seconds

        # CSV import
        csv_bytes = make_csv(args.csv_rows)
        with httpx.Client(base_url=base, timeout=600) as client:
            start = time.perf_counter()
            r = client.post("/api/analytics/upload-csv", files={"file": ("bench.csv", csv_bytes, "text/csv")})
            r.raise_for_status()
            csv_seconds = time.perf_counter() - start
            csv_result = r.json()
    finally:
        server.terminate()
        server.wait(timeout=10)

    # ---- Report ----
    print(f"## Benchmark results ({dialect})\n")
    print(
        f"Environment: Python {platform.python_version()}, {platform.system()} {platform.machine()}, "
        f"{os.cpu_count()} CPUs, single uvicorn worker, {dialect}. "
        f"Run on {datetime.now():%Y-%m-%d}.\n"
    )
    print(
        f"Dataset: {order_count:,} orders, {item_count:,} order items, {customer_count:,} customers "
        f"(365 days, seeded in {seed_seconds:.1f} s). Daily report with anomaly scan generated in "
        f"{report_seconds * 1000:.0f} ms (LLM excluded).\n"
    )
    print("### API latency (sequential, localhost HTTP)\n")
    print(f"| Endpoint | p50 | p95 | p99 | Requests |")
    print("| --- | --- | --- | --- | --- |")
    for name, samples in latency_rows:
        print(
            f"| `{name}` | {statistics.median(samples):.1f} ms | {percentile(samples, 95):.1f} ms | "
            f"{percentile(samples, 99):.1f} ms | {len(samples)} |"
        )
    print(
        f"\n### Throughput\n\n{throughput:,.0f} requests/s on `GET /api/analytics/revenue-by-region` "
        f"with {args.concurrency} concurrent clients ({per_worker * args.concurrency:,} requests, 0 errors).\n"
    )
    print("### SQL safety\n")
    print(f"- Validator blocked **{blocked}/{len(UNSAFE_QUERIES)}** unsafe queries and allowed **{allowed}/{len(SAFE_QUERIES)}** safe ones")
    print(
        f"- With the validator bypassed, the read-only transaction rejected **{rejected_by_db}/{len(WRITE_STATEMENTS)}** "
        f"write statements (orders before/after: {order_count:,}/{orders_after:,})"
    )
    print(f"- Validation takes {statistics.median(validator_samples) * 1000:.0f} µs per query (p50)\n")
    print("### Anomaly detection\n")
    print(
        f"Z-score detector (threshold 2.0) over {len(days)} days: flagged {len(flagged)} days, "
        f"**{true_positive}/{len(expected)}** injected spikes found. Precision {precision:.0%}, recall {recall:.0%}.\n"
    )
    print("### CSV import\n")
    print(
        f"{csv_result['rows_imported']:,} rows ({len(csv_bytes) / 1_048_576:.1f} MB) into "
        f"{csv_result['orders_created']:,} orders in {csv_seconds:.1f} s "
        f"(**{csv_result['rows_imported'] / csv_seconds:,.0f} rows/s**), validated and committed in one transaction."
    )


if __name__ == "__main__":
    main()
