import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from datetime import datetime
from decimal import Decimal

from app.main import app
from app.database import Base, get_db
from app import models

# File-based SQLite for isolated testing (avoids multi-connection isolation issues)
SQLALCHEMY_DATABASE_URL = "sqlite:///./test.db"
engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

@pytest.fixture(scope="module")
def db_session():
    # Setup test DB
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    
    # 1. Seed base data for testing
    region_north = models.Region(id=1, name="North")
    region_south = models.Region(id=2, name="South")
    db.add_all([region_north, region_south])
    db.commit()
    
    prod_widget = models.Product(id=1, name="Standard Widget", category="Office Supplies", price=Decimal("10.00"), sku="SKU-OFF-1001")
    prod_gadget = models.Product(id=2, name="Premium Gadget", category="Electronics", price=Decimal("100.00"), sku="SKU-ELE-1002")
    db.add_all([prod_widget, prod_gadget])
    db.commit()
    
    cust_john = models.Customer(id=1, first_name="John", last_name="Doe", email="john@example.com", region_id=1)
    cust_jane = models.Customer(id=2, first_name="Jane", last_name="Smith", email="jane@example.com", region_id=2)
    db.add_all([cust_john, cust_jane])
    db.commit()
    
    # Create orders across 3 distinct dates (with a huge spike on day 3)
    o1 = models.Order(id=1, customer_id=1, order_date=datetime(2026, 6, 1, 12, 0), status="Completed", total_amount=Decimal("20.00"))
    o2 = models.Order(id=2, customer_id=2, order_date=datetime(2026, 6, 2, 14, 0), status="Completed", total_amount=Decimal("100.00"))
    o3 = models.Order(id=3, customer_id=1, order_date=datetime(2026, 6, 3, 10, 0), status="Completed", total_amount=Decimal("1000.00")) # Anomaly day!
    db.add_all([o1, o2, o3])
    db.commit()
    
    oi1 = models.OrderItem(id=1, order_id=1, product_id=1, quantity=2, unit_price=Decimal("10.00"), total_price=Decimal("20.00"))
    oi2 = models.OrderItem(id=2, order_id=2, product_id=2, quantity=1, unit_price=Decimal("100.00"), total_price=Decimal("100.00"))
    oi3 = models.OrderItem(id=3, order_id=3, product_id=2, quantity=10, unit_price=Decimal("100.00"), total_price=Decimal("1000.00"))
    db.add_all([oi1, oi2, oi3])
    db.commit()

    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture(scope="module")
def client(db_session):
    def override_get_db():
        try:
            yield db_session
        finally:
            pass
            
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_root_endpoint(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["status"] == "online"


def test_revenue_by_region(client):
    response = client.get("/api/analytics/revenue-by-region")
    assert response.status_code == 200
    data = response.json()
    
    # We should have revenue for North (o1=20, o3=1000 => 1020) and South (o2=100)
    regions = {item["region"]: item["revenue"] for item in data}
    assert "North" in regions
    assert "South" in regions
    assert regions["North"] == 1020.0
    assert regions["South"] == 100.0


def test_top_products(client):
    response = client.get("/api/analytics/top-products?limit=2")
    assert response.status_code == 200
    data = response.json()
    
    assert len(data) == 2
    assert data[0]["name"] == "Premium Gadget"
    assert data[0]["revenue"] == 1100.0 # oi2 (100) + oi3 (1000)
    assert data[1]["name"] == "Standard Widget"
    assert data[1]["revenue"] == 20.0


def test_revenue_anomalies(client):
    # threshold = 1.0 (so o3's massive revenue of 1000 on June 3rd is flagged)
    response = client.get("/api/analytics/anomalies?threshold=1.0")
    assert response.status_code == 200
    data = response.json()
    
    # Verify anomaly flagging
    anomaly_days = {item["date"]: item["is_anomaly"] for item in data}
    assert "2026-06-03" in anomaly_days
    assert anomaly_days["2026-06-03"] is True  # Flags spiked revenue day
    assert anomaly_days["2026-06-01"] is False # Standard day remains normal


def test_text_to_sql_security(client):
    from unittest.mock import patch
    
    # Unsafe query check: drop database attempts
    with patch("app.services.llm.generate_sql", return_value="DROP TABLE orders;"):
        response = client.post(
            "/api/analytics/text-to-sql",
            json={"question": "Drop the database table orders and wipe everything"}
        )
        assert response.status_code == 400
        assert "security check failed" in response.json()["detail"].lower()
    
    # Unsafe query check: delete statements
    with patch("app.services.llm.generate_sql", return_value="DELETE FROM customers WHERE region_id = 2;"):
        response = client.post(
            "/api/analytics/text-to-sql",
            json={"question": "Delete all rows from customers where region is South"}
        )
        assert response.status_code == 400
        assert "security check failed" in response.json()["detail"].lower()


def test_text_to_sql_valid(client):
    # Valid query using default mock loader
    response = client.post(
        "/api/analytics/text-to-sql",
        json={"question": "Give me the monthly sales revenue trends"}
    )
    assert response.status_code == 200
    data = response.json()
    assert "sql" in data
    assert "results" in data
    assert "insight" in data
    assert len(data["results"]) > 0


# --- SQL safety ---------------------------------------------------------------

@pytest.mark.parametrize("sql", [
    "SELECT * FROM products",
    "SELECT * FROM products;",
    "select(1)",
    "WITH t AS (SELECT id FROM orders) SELECT COUNT(*) FROM t",
    "SELECT REPLACE(name, 'a', 'b') FROM products",
    "SELECT name AS \"Update Count\" FROM products",
    "SELECT * FROM products WHERE name = 'Reset; Drop Button'",
    "SELECT created_at FROM customers",
    "SELECT * FROM products ORDER BY price DESC LIMIT 5 OFFSET 5",
])
def test_sql_safety_allows_read_only_queries(sql):
    from app.services.llm import validate_sql_safety
    assert validate_sql_safety(sql) == (True, None)


@pytest.mark.parametrize("sql", [
    "DROP TABLE orders;",
    "DELETE FROM customers WHERE region_id = 2;",
    "SELECT 1; DROP TABLE orders",
    "SELECT pg_sleep(600)",
    "SELECT pg_read_file('/etc/passwd')",
    "SELECT * INTO backup FROM orders",
    "WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d",
    "SELECT * FROM orders FOR UPDATE",
    "SELECT set_config('statement_timeout', '0', false)",
    "PRAGMA query_only = OFF",
    "/* comment */ UPDATE orders SET status = 'x'",
])
def test_sql_safety_rejects_unsafe_queries(sql):
    from app.services.llm import validate_sql_safety
    is_safe, reason = validate_sql_safety(sql)
    assert is_safe is False
    assert reason


def test_read_only_execution_blocks_writes(db_session):
    """Second layer of defence: even if validation were bypassed, writes fail."""
    from app.routers.analytics import run_read_only_query

    with pytest.raises(Exception):
        run_read_only_query(db_session, "DELETE FROM orders")
    assert db_session.query(models.Order).count() == 3

    # The connection is reset afterwards, so normal writes still work.
    cols, rows, truncated = run_read_only_query(db_session, "SELECT COUNT(*) AS n FROM orders")
    assert cols == ["n"] and rows[0][0] == 3 and truncated is False


# --- Anomaly detection ----------------------------------------------------------

def test_anomalies_include_days_without_orders():
    from sqlalchemy.pool import StaticPool
    from app.services.anomaly import detect_anomalies_for_dates

    mem_engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=mem_engine)
    session = sessionmaker(bind=mem_engine)()
    try:
        session.add(models.Region(id=1, name="North"))
        session.add(models.Customer(id=1, first_name="A", last_name="B", email="a@b.com", region_id=1))
        session.add_all([
            models.Order(customer_id=1, order_date=datetime(2026, 6, 1, 9), status="Completed", total_amount=Decimal("50.00")),
            models.Order(customer_id=1, order_date=datetime(2026, 6, 4, 9), status="Completed", total_amount=Decimal("70.00")),
        ])
        session.commit()

        result = detect_anomalies_for_dates(session)
        by_date = {item["date"].isoformat(): item["total_amount"] for item in result}
        assert by_date == {
            "2026-06-01": 50.0,
            "2026-06-02": 0.0,
            "2026-06-03": 0.0,
            "2026-06-04": 70.0,
        }
    finally:
        session.close()
        mem_engine.dispose()


# --- CSV upload (runs last: it adds rows to the shared test database) -----------

CSV_HEADER = "order_date,customer_first_name,customer_last_name,customer_email,region,product_name,category,price,quantity,status,order_id\n"


def _upload(client, body, filename="sales.csv"):
    return client.post(
        "/api/analytics/upload-csv",
        files={"file": (filename, (CSV_HEADER + body).encode(), "text/csv")},
    )


def test_csv_upload_blank_status_defaults_to_completed(client, db_session):
    response = _upload(client, "2026-07-01,Ann,Lee,ann@example.com,East,Desk Lamp,Furniture,25.50,2,,\n")
    assert response.status_code == 200, response.json()

    order = (
        db_session.query(models.Order)
        .join(models.Customer)
        .filter(models.Customer.email == "ann@example.com")
        .one()
    )
    assert order.status == "Completed"
    # The CSV price is used for the line item.
    assert order.total_amount == Decimal("51.00")
    assert order.items[0].unit_price == Decimal("25.50")
    assert order.items[0].product.sku.startswith("SKU-FUR-")


def test_csv_upload_groups_orders_correctly(client, db_session):
    body = (
        # Same customer, date only, no order_id: two separate orders.
        "2026-07-02,Bob,Ray,bob@example.com,West,Desk Lamp,Furniture,25.50,1,Completed,\n"
        "2026-07-02,Bob,Ray,bob@example.com,West,Paper Pack,Office Supplies,5.00,3,Pending,\n"
        # Shared order_id: one order with two items.
        "2026-07-03,Bob,Ray,bob@example.com,West,Desk Lamp,Furniture,25.50,1,completed,A-100\n"
        "2026-07-03,Bob,Ray,bob@example.com,West,Paper Pack,Office Supplies,5.00,2,completed,A-100\n"
    )
    response = _upload(client, body)
    assert response.status_code == 200, response.json()
    assert response.json()["rows_imported"] == 4
    assert response.json()["orders_created"] == 3

    orders = (
        db_session.query(models.Order)
        .join(models.Customer)
        .filter(models.Customer.email == "bob@example.com")
        .order_by(models.Order.id)
        .all()
    )
    assert [(o.status, o.total_amount, len(o.items)) for o in orders] == [
        ("Completed", Decimal("25.50"), 1),
        ("Pending", Decimal("15.00"), 1),
        ("Completed", Decimal("35.50"), 2),
    ]


def test_csv_upload_invalid_row_imports_nothing(client, db_session):
    orders_before = db_session.query(models.Order).count()
    body = (
        "2026-07-04,Cy,Dee,cy@example.com,North,Desk Lamp,Furniture,25.50,1,,\n"
        "not-a-date,Cy,Dee,cy@example.com,North,Desk Lamp,Furniture,25.50,1,,\n"
    )
    response = _upload(client, body)
    assert response.status_code == 400
    assert "Row 3" in response.json()["detail"]
    db_session.expire_all()
    assert db_session.query(models.Order).count() == orders_before
    assert db_session.query(models.Customer).filter(models.Customer.email == "cy@example.com").count() == 0


def test_csv_upload_rejects_non_csv(client):
    response = _upload(client, "", filename="sales.txt")
    assert response.status_code == 400


def test_postgres_urls_use_installed_driver():
    from app.database import normalize_database_url

    assert normalize_database_url("postgresql://u:p@db:5432/a") == "postgresql+psycopg2://u:p@db:5432/a"
    assert normalize_database_url("postgres://u:p@db/a") == "postgresql+psycopg2://u:p@db/a"
    assert normalize_database_url("postgresql+psycopg2://u:p@db/a") == "postgresql+psycopg2://u:p@db/a"
    assert normalize_database_url("sqlite:///./analytics.db") == "sqlite:///./analytics.db"


# --- Result and prompt size limits --------------------------------------------

def test_text_to_sql_caps_returned_rows(client):
    from unittest.mock import patch
    from app.config import settings

    with patch.object(settings, "text_to_sql_max_rows", 2), \
         patch("app.services.llm.generate_sql", return_value="SELECT id FROM orders ORDER BY id"):
        response = client.post("/api/analytics/text-to-sql", json={"question": "all orders"})
    assert response.status_code == 200, response.json()
    data = response.json()
    assert len(data["results"]) == 2
    assert data["truncated"] is True


def test_insight_prompt_includes_limited_rows():
    from unittest.mock import patch
    from app.config import settings
    from app.services.llm import summarize_data_for_prompt

    rows = [{"id": i} for i in range(10)]
    with patch.object(settings, "insight_max_rows", 3):
        text = summarize_data_for_prompt(rows)
    assert "{'id': 2}" in text and "{'id': 3}" not in text
    assert "first 3 of 10 rows" in text
    assert summarize_data_for_prompt([{"id": 1}]) == "[{'id': 1}]"


def test_daily_summary_lists_only_flagged_anomalies():
    from datetime import date
    from app.services.llm import format_recent_anomalies

    days = [
        {"date": date(2026, 6, 1), "total_amount": 10.0, "z_score": 0.1, "is_anomaly": False},
        {"date": date(2026, 6, 2), "total_amount": 900.0, "z_score": 3.2, "is_anomaly": True},
        {"date": date(2026, 6, 3), "total_amount": 12.0, "z_score": 0.2, "is_anomaly": False},
    ]
    assert format_recent_anomalies(days) == "- 2026-06-02: revenue $900.00 (z-score +3.20)"
    assert format_recent_anomalies(days[:1]) == "None"


def test_cors_allows_only_configured_origins(client):
    allowed = client.options(
        "/api/health",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:5173"

    blocked = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in blocked.headers


# --- LLM provider selection -----------------------------------------------------

@pytest.mark.parametrize("value, expected", [
    (None, None),
    ("", None),
    ("  ", None),
    ("your_gemini_api_key_here", None),
    ("your_openai_api_key_here", None),
    ("change_me", None),
    ("AIzaRealLookingKey123", "AIzaRealLookingKey123"),
    ('"sk-quoted-key"', "sk-quoted-key"),
])
def test_placeholder_api_keys_are_ignored(value, expected):
    from app.services.llm import configured_key
    assert configured_key(value) == expected


def _patch_providers(monkeypatch, provider, gemini=None, openai=None):
    """gemini/openai: None = not configured, str = reply, Exception = raised."""
    from app.services import llm
    from app.config import settings

    def make(result):
        def call(prompt, system_instruction):
            if isinstance(result, Exception):
                raise result
            return result
        return call

    monkeypatch.setattr(settings, "llm_provider", provider)
    monkeypatch.setattr(llm, "gemini_available", gemini is not None)
    monkeypatch.setattr(llm, "openai_available", openai is not None)
    monkeypatch.setattr(llm, "_call_gemini", make(gemini))
    monkeypatch.setattr(llm, "_call_openai", make(openai))
    return llm


def test_llm_uses_preferred_provider(monkeypatch):
    llm = _patch_providers(monkeypatch, "openai", gemini="from gemini", openai="from openai")
    assert llm.call_llm("hi") == "from openai"


def test_llm_falls_back_to_other_provider(monkeypatch):
    llm = _patch_providers(monkeypatch, "gemini", gemini=RuntimeError("bad key"), openai="from openai")
    assert llm.call_llm("hi") == "from openai"


def test_llm_error_names_every_failed_provider(monkeypatch):
    llm = _patch_providers(
        monkeypatch, "gemini",
        gemini=RuntimeError("API key not valid"),
        openai=RuntimeError("Error code: 429 - no credits"),
    )
    with pytest.raises(RuntimeError) as excinfo:
        llm.call_llm("hi")
    assert str(excinfo.value) == "Gemini: API key not valid | OpenAI: Error code: 429 - no credits"


def test_llm_without_keys_returns_demo_response(monkeypatch):
    llm = _patch_providers(monkeypatch, "gemini")
    assert "Demo Mode" in llm.call_llm("hello")
