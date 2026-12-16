# AI-Powered Business Insights 

A full-stack, enterprise-grade business intelligence and analytics application. Designed as a portfolio project demonstrating Python backend architecture, secure SQL modeling, GenAI integrations (Text-to-SQL and narrative reports), and interactive data visualizations.

---

## Architecture Diagram

```mermaid
graph TD
    subgraph Frontend [React.js Client - Vite]
        UI[Dashboard / Chat UI / Reports]
        RC[Recharts Visualizations]
        UI --> RC
    end

    subgraph Backend [FastAPI Server]
        API[Router: Entities & Analytics]
        SEC[SQL Safety Validator]
        ANM[Z-Score Outlier Engine]
        LLM[LLM Service: Gemini / OpenAI]
        JOB[APScheduler Daily Job]
        
        API --> SEC
        API --> ANM
        API --> LLM
        JOB --> ANM
        JOB --> LLM
    end

    subgraph Database [PostgreSQL / SQLite]
        DB[(Sales Ledger Data)]
        KPI[(KPI & Report Cache)]
    end

    UI -->|JSON REST Requests| API
    SEC -->|Safe Read-Only SQL| DB
    ANM -->|Statistical Queries| DB
    JOB -->|Daily KPI Updates| KPI
    API -->|Read Report Cache| KPI
```

---

## Features

1. **Analytical Data Layer**: Normalized relational schema encompassing Products, Regions, Customers, Orders, and Order Items. Includes a statistical caching table for Daily KPIs.
2. **FastAPI Web Service**: Features REST CRUD endpoints for core assets alongside statistical routers computing monthly revenues, category splits, and daily Z-score anomalies.
3. **Secure Text-to-SQL Interface**: Converts unstructured business queries (e.g. *“what is our top selling product category?”*) into clean SQL statements. Statements undergo regex-token filters preventing mutation commands (`INSERT`, `UPDATE`, `DROP`, etc.) prior to database execution.
4. **Natural Language Summarization**: Connects to the Gemini/OpenAI API to parse raw result arrays into context-rich executive summaries.
5. **Automated Reporter**: A background job script that triggers daily to compute performance statistics, flag outliers, compile a markdown brief, and write the report back to the system database cache.
6. **Polished SPA UI**: Visual dashboard rendering trends, shares, and bar splits via Recharts. Includes an inline conversational console mapping natural language queries directly to data tables and inline graphs.

---

## Local Development (Quickstart with SQLite)

The repository comes pre-configured with a database-agnostic design, defaulting to a local SQLite database for zero-setup development.

### Backend Setup

1. **Initialize Virtual Environment & Install Dependencies**:
   ```bash
   python -m venv venv
   # Windows PowerShell
   venv\Scripts\Activate.ps1
   # Linux/macOS
   source venv/bin/activate

   # requirements-dev.txt adds the test tools on top of requirements.txt
   pip install -r backend/requirements-dev.txt
   ```

2. **Configure Environment Variables**:
   Copy `.env.example` to `backend/.env` and fill in your keys. All backend commands below are run from the `backend/` folder, which is where `.env` is read from and where the SQLite file `analytics.db` is created:
   ```env
   DATABASE_URL=sqlite:///./analytics.db
   LLM_PROVIDER=gemini
   GEMINI_API_KEY=your_gemini_api_key_here
   # Optional: override the model names if a provider retires them
   GEMINI_MODEL=gemini-3.5-flash-lite
   OPENAI_MODEL=gpt-4o-mini
   ```
   Without an API key, the AI features return built-in demo responses.

3. **Seed Database**:
   Runs the Faker mock generator to create 365 days of transactions (including spiked anomaly days). This drops and recreates all tables; add `--if-empty` to seed only a database that has no data yet:
   ```bash
   cd backend
   python scripts/seed.py
   ```

4. **Compile Initial Daily Report Cache**:
   ```bash
   python scripts/daily_report.py --run-now
   ```

5. **Start FastAPI Application**:
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
   Open `http://localhost:8000/docs` to test endpoints via Swagger.

6. **Execute Unit Tests**:
   ```bash
   python -m pytest tests/
   ```

---

### Frontend Setup

1. **Install Modules**:
   ```bash
   cd frontend
   npm install
   ```

2. **Launch Local Server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173` to explore the dashboard. The Vite dev server forwards `/api` requests to the backend on `http://localhost:8000`. To call a backend on a different origin instead, set `VITE_API_BASE_URL` (for example `VITE_API_BASE_URL=https://api.example.com npm run build`).

---

## Containerized Deployment (Docker + PostgreSQL)

For production staging (deployable to AWS EC2/RDS free tiers), the system orchestrates a PostgreSQL container, FastAPI backend, and Nginx reverse proxy.

1. **Configure Root Environment**:
   Populate `.env` in the root workspace folder:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   LLM_PROVIDER=gemini
   POSTGRES_PASSWORD=choose_a_strong_password
   ```
   PostgreSQL is published on `127.0.0.1:5432` only, so it is not reachable from other machines. Set `POSTGRES_PASSWORD` before the first start: PostgreSQL only applies it when the data volume is created, so changing it later also requires `docker compose down -v` (which deletes the data).

2. **Build and Compose Containers**:
   ```bash
   docker compose up --build
   ```
   On first start the backend seeds the empty PostgreSQL database with mock data and generates the first daily report, so the dashboard has data straight away. Existing data is never overwritten; set `SEED_ON_STARTUP=false` in `.env` to skip seeding entirely. A `scheduler` container regenerates the daily report every day at 01:00 (container time, UTC).

3. **Reseed From Scratch (Optional)**:
   ```bash
   docker exec -it pulse_fastapi_backend python scripts/seed.py
   docker exec -it pulse_fastapi_backend python scripts/daily_report.py --run-now
   ```

4. **Access Endpoints**:
   - **Frontend Dashboard**: `http://localhost` (Nginx port 80)
   - **FastAPI Documentation**: `http://localhost:8000/docs`

   The dashboard calls the API through nginx on the same origin. To let another site call the API from a browser, list it in `CORS_ORIGINS` (comma-separated).

---

## SQL Safety & Sanitization Logic

Arbitrary SQL execution poses injection risks. The safety framework enforces three layers:

1. **Statement Check**: Comments are stripped and the query must be a single statement starting with `SELECT` or `WITH` (common table expressions).
2. **Keyword & Function Blocklist**: Outside string literals and quoted identifiers, the validator rejects write and session commands (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `CREATE`, `GRANT`, `REVOKE`, `INTO`, `COPY`, `MERGE`, `SET`, `PRAGMA`, `ATTACH`, ...), row-locking clauses (`FOR UPDATE`), and dangerous functions such as `pg_sleep`, `pg_read_file`, `set_config`, `dblink` and `load_extension`.
3. **Execution Context**: The query runs on its own connection inside a read-only transaction (`SET TRANSACTION READ ONLY` on PostgreSQL, `PRAGMA query_only` on SQLite), so any modification is rejected by the database engine itself. On PostgreSQL a statement timeout (`SQL_STATEMENT_TIMEOUT_MS`, default 5000 ms) stops runaway queries.

For production, also connect with a database user that only has `SELECT` privileges.

## CSV Import Format

`POST /api/analytics/upload-csv` (the **Upload CSV** tab) accepts a CSV with these columns:

| Column | Required | Notes |
| --- | --- | --- |
| `order_date` | yes | `YYYY-MM-DD` or `YYYY-MM-DD HH:MM:SS` |
| `customer_first_name`, `customer_last_name`, `customer_email` | yes | Customers are matched by email (case-insensitive) |
| `region` | yes | Used for new customers |
| `product_name`, `category` | yes | Products are matched by name |
| `price` | yes | Unit price for this line item |
| `quantity` | yes | Whole number greater than zero |
| `status` | no | `Completed`, `Pending` or `Cancelled`; blank means `Completed` |
| `order_id` | no | Rows with the same `order_id` become one multi-item order |

Without `order_id`, rows for the same customer with the exact same timestamp are grouped into one order, and rows with a date only become separate orders. The import is all-or-nothing: if any row is invalid, the response names the row and nothing is saved.
