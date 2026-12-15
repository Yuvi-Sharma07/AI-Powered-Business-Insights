#!/bin/sh
set -e

# Seed mock data on first start only (never wipes an existing database).
if [ "${SEED_ON_STARTUP:-true}" = "true" ]; then
    python scripts/seed.py --if-empty
fi

# Make sure the dashboard has a "latest daily insight" to show.
python scripts/daily_report.py --run-now || echo "Daily report generation failed; continuing startup."

exec uvicorn app.main:app --host "${HOST:-0.0.0.0}" --port "${PORT:-8000}"
