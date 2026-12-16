# Pulse Analytics: AI-Powered Business Insights

[![CI](https://github.com/Yuvi-Sharma07/AI-Powered-Business-Insights/actions/workflows/ci.yml/badge.svg)](https://github.com/Yuvi-Sharma07/AI-Powered-Business-Insights/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/live%20demo-open-2ea44f)](https://yuvi-sharma07.github.io/AI-Powered-Business-Insights/)

A full-stack sales analytics dashboard where you can ask business questions in plain English. It turns them into safe SQL, runs them, and explains the answer.

### [▶ Open the live demo](https://yuvi-sharma07.github.io/AI-Powered-Business-Insights/)

The live demo runs in your browser on built-in sample data, with no backend, so it labels itself **Demo Mode** and Ask AI gives sample answers. To use real data and live AI answers, run the full app with Docker (see [Quick start](#quick-start-docker)).

![Pulse Analytics dashboard](docs/screenshots/dashboard.jpg)

---

## About

Pulse Analytics is a business intelligence app for a retail sales ledger. It brings together what a small team usually needs from its sales data:

- **A dashboard** of revenue, orders, average order value, monthly trends, top products and regional share.
- **Ask AI**: type a question like *"Which region had the highest revenue?"*. An LLM (Google Gemini or OpenAI) writes the SQL, a safety layer checks it, the database runs it read-only, and the AI summarises the result.
- **Anomaly detection**: daily revenue is scored with Z-scores, so unusual days are flagged automatically.
- **A daily AI report**: a scheduled job writes an executive summary of yesterday's numbers every morning.
- **CSV import**: upload your own sales export and the dashboard rebuilds from it.

I built it as a portfolio project to show end-to-end engineering: a FastAPI backend with a normalised SQL schema, secure Text-to-SQL, statistical analysis with pandas, a React and Recharts frontend, and a Docker and PostgreSQL deployment with tests and CI.

---

## Features

| Area | What it does |
| --- | --- |
| **Dashboard** | KPI cards, month-over-month revenue and order trends, top products, revenue share by region |
| **Ask AI (Text-to-SQL)** | Natural-language questions become SQL, with the result shown as a table, an inline chart and a written insight |
| **SQL safety** | Single-statement `SELECT`/`WITH` only, keyword and function blocklist, read-only transaction, statement timeout |
| **Anomaly detection** | Z-score outliers on daily revenue; days without orders count as zero |
| **Daily report** | Scheduled at 01:00; saves KPIs and an AI summary to the database and a Markdown file |
| **CSV import** | Validates every row, groups line items into orders and imports all-or-nothing |
| **Demo mode** | The frontend falls back to sample data when no backend is reachable |

## Screenshots

| Ask AI | Daily report |
| --- | --- |
| ![Ask AI answering a question with a table](docs/screenshots/ask-ai.jpg) | ![Daily AI report with anomaly ledger](docs/screenshots/daily-report.jpg) |

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, Recharts, lucide-react |
| Backend | Python 3.11+, FastAPI, SQLAlchemy 2, pandas, APScheduler |
| AI | Google Gemini (`google-genai`) or OpenAI, with automatic fallback between them |
| Database | PostgreSQL 15 (Docker) or SQLite (local development) |
| Infrastructure | Docker Compose, nginx, GitHub Actions (CI and the live demo on GitHub Pages) |

## Architecture

```mermaid
graph TD
    subgraph Frontend [React + Vite, served by nginx]
        UI[Dashboard / Ask AI / Reports / CSV upload]
    end

    subgraph Backend [FastAPI]
        API[REST API]
        SEC[SQL safety validator]
        RO[Read-only query runner]
        ANM[Z-score anomaly engine]
        LLM[LLM service: Gemini / OpenAI]
    end

    JOB[Scheduler: daily report at 01:00]

    subgraph Database [PostgreSQL / SQLite]
        DB[(Sales ledger)]
        KPI[(Daily KPI and report cache)]
    end

    UI -->|/api via nginx proxy| API
    API --> LLM
    API --> SEC --> RO -->|read-only transaction| DB
    API --> ANM --> DB
    JOB --> ANM
    JOB --> LLM
    JOB --> KPI
    API --> KPI
```

---

## Quick start (Docker)

You need [Git](https://git-scm.com/) and [Docker Desktop](https://www.docker.com/products/docker-desktop/), with Docker Desktop running.

1. **Download the project:**
   ```bash
   git clone https://github.com/Yuvi-Sharma07/AI-Powered-Business-Insights.git
   cd AI-Powered-Business-Insights
   ```
2. **Create your settings file** and open it:
   ```bash
   cp .env.example .env
   ```
   Fill in at least these two values:
   ```env
   GEMINI_API_KEY=your key from https://aistudio.google.com (free)
   POSTGRES_PASSWORD=choose_a_strong_password
   ```
   Without an API key the app still runs, and Ask AI answers in demo mode.
3. **Start everything:**
   ```bash
   docker compose up --build
   ```
   The first build takes a few minutes. On first start the database is filled with a year of sample sales data and the first daily report is generated.
4. **Open the app:**
   - Dashboard: http://localhost
   - API documentation (Swagger): http://localhost:8000/docs

Stop with `Ctrl + C`. Next time, `docker compose up` is enough. To wipe the data and start fresh, run `docker compose down -v`.

> **Notes**
> - PostgreSQL is published on `127.0.0.1:5432` only. Its password is applied when the data volume is first created, so changing `POSTGRES_PASSWORD` later also needs `docker compose down -v` (this deletes the data).
> - A `scheduler` container regenerates the daily report every day at 01:00 UTC.

## Run without Docker

This uses SQLite, so no database server is needed. You need Python 3.11 or newer and Node.js 22.

**Backend** (terminal 1):

```bash
python -m venv venv
venv\Scripts\Activate.ps1          # Windows PowerShell
# source venv/bin/activate         # macOS / Linux
pip install -r backend/requirements-dev.txt
cd backend
cp ../.env.example .env            # then add your GEMINI_API_KEY
python scripts/seed.py             # sample data
python scripts/daily_report.py --run-now
uvicorn app.main:app --port 8000 --reload
```

**Frontend** (terminal 2):

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The Vite dev server forwards `/api` requests to the backend on port 8000.

## Configuration

All settings are read from `.env`. See [`.env.example`](.env.example) for the full list.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | (none) | Google Gemini API key |
| `OPENAI_API_KEY` | (none) | Optional OpenAI key, used as a backup provider |
| `LLM_PROVIDER` | `gemini` | Provider tried first: `gemini` or `openai` |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model name |
| `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI model name |
| `DATABASE_URL` | `sqlite:///./analytics.db` | Database connection (Docker sets this to PostgreSQL) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `postgres` / `postgres` / `analytics` | Docker PostgreSQL credentials |
| `SQL_STATEMENT_TIMEOUT_MS` | `5000` | Maximum run time of AI-generated SQL (PostgreSQL) |
| `TEXT_TO_SQL_MAX_ROWS` | `500` | Maximum rows returned by Ask AI |
| `INSIGHT_MAX_ROWS` | `50` | Maximum rows sent to the LLM for a summary |
| `CORS_ORIGINS` | `http://localhost:5173` | Browser origins allowed to call the API directly |
| `SEED_ON_STARTUP` | `true` | Docker: seed an empty database with sample data |
| `VITE_API_BASE_URL` | (empty) | Frontend build: call an API on another origin |

## API

Interactive documentation is at `/docs` when the backend is running.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/analytics/revenue-by-region` | Completed revenue per region |
| `GET` | `/api/analytics/top-products?limit=5` | Best-selling products by revenue |
| `GET` | `/api/analytics/monthly-trends` | Revenue and order count per month |
| `GET` | `/api/analytics/anomalies?threshold=2.0` | Daily revenue with Z-scores and outlier flags |
| `GET` | `/api/analytics/daily-insights/latest` | Latest daily KPI report |
| `POST` | `/api/analytics/text-to-sql` | `{"question": "..."}` → SQL, rows and an AI insight |
| `POST` | `/api/analytics/generate-insight` | AI summary of any JSON data |
| `POST` | `/api/analytics/upload-csv` | Import a sales CSV (multipart `file`) |
| `GET`/`POST` | `/api/regions`, `/api/products`, `/api/customers`, `/api/orders` | List and create records |

## CSV import format

The **Import CSV** tab accepts a CSV with these columns:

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

## How Ask AI keeps SQL safe

AI-generated SQL is never trusted. Three layers stand between it and the database:

1. **Statement check.** Comments are stripped, and the query must be a single statement starting with `SELECT` or `WITH`.
2. **Blocklist.** Outside string literals and quoted identifiers, write and session commands (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `CREATE`, `SET`, `PRAGMA`, `ATTACH`, ...), row locks (`FOR UPDATE`) and dangerous functions (`pg_sleep`, `pg_read_file`, `set_config`, `dblink`, `load_extension`, ...) are rejected.
3. **Read-only execution.** The query runs on its own connection inside a read-only transaction (`SET TRANSACTION READ ONLY` on PostgreSQL, `PRAGMA query_only` on SQLite), so the database itself refuses any change. On PostgreSQL a statement timeout stops runaway queries.

Results are capped at `TEXT_TO_SQL_MAX_ROWS` rows, and at most `INSIGHT_MAX_ROWS` rows are sent to the LLM. For production, also connect with a database user that only has `SELECT` privileges.

## Testing and CI

```bash
cd backend
python -m pytest tests/
```

Every push and pull request runs [GitHub Actions](.github/workflows/ci.yml):
- backend tests on Python 3.11 and 3.13
- a PostgreSQL smoke test of every analytics endpoint
- frontend lint and build
- Docker image builds

Every push to `main` that changes the frontend redeploys the [live demo](.github/workflows/pages.yml).

## Project structure

```
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI app, CORS, health check
│   │   ├── config.py          # Settings from .env
│   │   ├── database.py        # Engine and session
│   │   ├── models.py          # SQLAlchemy models
│   │   ├── schemas.py         # Pydantic schemas
│   │   ├── routers/           # Entity and analytics endpoints
│   │   └── services/          # LLM (Text-to-SQL, insights) and anomaly detection
│   ├── scripts/
│   │   ├── seed.py            # Sample data generator
│   │   └── daily_report.py    # Daily KPI report and scheduler
│   ├── tests/
│   └── entrypoint.sh          # Docker start: seed if empty, report, serve
├── frontend/
│   ├── src/                   # React app (App.jsx, styles)
│   └── nginx.conf             # Serves the app and proxies /api
├── docs/screenshots/
├── docker-compose.yml
└── .env.example
```

## Contributors

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/Yuvi-Sharma07">
        <img src="https://github.com/Yuvi-Sharma07.png" width="100" alt="Yuvraj Sharma" /><br />
        <sub><b>Yuvraj Sharma</b></sub>
      </a>
    </td>
  </tr>
</table>
