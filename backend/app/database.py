from datetime import datetime, timezone
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from app.config import settings


def normalize_database_url(url: str) -> str:
    """
    Pin PostgreSQL URLs to the psycopg2 driver installed by requirements.txt.
    SQLAlchemy 2.1 changed the default driver for "postgresql://" to psycopg 3,
    so a plain URL would otherwise fail with "No module named 'psycopg'".
    """
    for prefix in ("postgresql://", "postgres://"):
        if url.startswith(prefix):
            return "postgresql+psycopg2://" + url[len(prefix):]
    return url


DATABASE_URL = normalize_database_url(settings.database_url)

# Determine if we're using SQLite to apply specific configurations
connect_args = {}
if DATABASE_URL.startswith("sqlite"):
    connect_args["check_same_thread"] = False

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def utcnow():
    """Current UTC time as a naive datetime (the DateTime columns are timezone-naive)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)
