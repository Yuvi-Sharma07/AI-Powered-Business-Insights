from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import text, func
from typing import List, Any, Dict, Optional, Tuple
from decimal import Decimal, InvalidOperation
from datetime import datetime, date, timezone
import hashlib
import io
import pandas as pd

from app import database, models, schemas
from app.config import settings
from app.services import anomaly, llm

router = APIRouter()

def make_serializable(val: Any) -> Any:
    """Helper to convert database types (Decimal, datetime) into JSON-serializable types."""
    if isinstance(val, Decimal):
        return float(val)
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    return val


@router.get("/revenue-by-region")
def get_revenue_by_region(db: Session = Depends(database.get_db)):
    """Computes total completed revenue aggregated by region."""
    sql = """
        SELECT r.name as region, SUM(oi.total_price) as revenue
        FROM regions r
        JOIN customers c ON c.region_id = r.id
        JOIN orders o ON o.customer_id = c.id
        JOIN order_items oi ON oi.order_id = o.id
        WHERE o.status = 'Completed'
        GROUP BY r.name
        ORDER BY revenue DESC
    """
    result = db.execute(text(sql))
    cols = list(result.keys())
    return [
        {col: make_serializable(row[i]) for i, col in enumerate(cols)}
        for row in result.fetchall()
    ]


@router.get("/top-products")
def get_top_products(limit: int = 5, db: Session = Depends(database.get_db)):
    """Retrieves top best-selling products by quantity and generated revenue."""
    sql = """
        SELECT p.name, p.category, SUM(oi.quantity) as quantity_sold, SUM(oi.total_price) as revenue
        FROM products p
        JOIN order_items oi ON oi.product_id = p.id
        JOIN orders o ON oi.order_id = o.id
        WHERE o.status = 'Completed'
        GROUP BY p.name, p.category
        ORDER BY revenue DESC
        LIMIT :limit
    """
    result = db.execute(text(sql), {"limit": limit})
    cols = list(result.keys())
    return [
        {col: make_serializable(row[i]) for i, col in enumerate(cols)}
        for row in result.fetchall()
    ]


@router.get("/monthly-trends")
def get_monthly_trends(db: Session = Depends(database.get_db)):
    """Computes month-over-month sales trends."""
    dialect = db.bind.dialect.name
    if dialect == "sqlite":
        sql = """
            SELECT strftime('%Y-%m', o.order_date) as month, SUM(o.total_amount) as revenue, COUNT(o.id) as order_count
            FROM orders o
            WHERE o.status = 'Completed'
            GROUP BY month
            ORDER BY month
        """
    else:
        sql = """
            SELECT TO_CHAR(o.order_date, 'YYYY-MM') as month, SUM(o.total_amount) as revenue, COUNT(o.id) as order_count
            FROM orders o
            WHERE o.status = 'Completed'
            GROUP BY month
            ORDER BY month
        """
    result = db.execute(text(sql))
    cols = list(result.keys())
    return [
        {col: make_serializable(row[i]) for i, col in enumerate(cols)}
        for row in result.fetchall()
    ]


@router.get("/anomalies")
def get_revenue_anomalies(threshold: float = 2.0, db: Session = Depends(database.get_db)):
    """Analyzes daily sales to flag outlier dates using Z-scores."""
    anomalies_list = anomaly.detect_anomalies_for_dates(db, threshold=threshold)
    # Serialize decimals/dates inside list
    serialized = []
    for item in anomalies_list:
        serialized.append({
            "date": make_serializable(item["date"]),
            "total_revenue": make_serializable(item["total_amount"]),
            "z_score": float(item["z_score"]),
            "is_anomaly": bool(item["is_anomaly"])
        })
    # Sort by date descending
    serialized.sort(key=lambda x: x["date"], reverse=True)
    return serialized


def run_read_only_query(
    db: Session, sql_query: str, max_rows: Optional[int] = None
) -> Tuple[List[str], list, bool]:
    """
    Executes a generated query on its own connection in a read-only transaction,
    so that even a query that slips past validate_sql_safety cannot modify data.
    On PostgreSQL a statement timeout is also applied.

    Returns (column names, rows, truncated). With max_rows, at most that many
    rows are fetched and truncated tells whether more rows matched.
    """
    engine = db.get_bind()
    dialect = engine.dialect.name
    with engine.connect() as conn:
        try:
            with conn.begin() as trans:
                if dialect == "sqlite":
                    conn.exec_driver_sql("PRAGMA query_only = ON")
                elif dialect == "postgresql":
                    conn.exec_driver_sql("SET TRANSACTION READ ONLY")
                    conn.exec_driver_sql(
                        f"SET LOCAL statement_timeout = {int(settings.sql_statement_timeout_ms)}"
                    )
                result = conn.execute(text(sql_query))
                column_names = list(result.keys())
                if max_rows is None:
                    rows = result.fetchall()
                    truncated = False
                else:
                    rows = result.fetchmany(max_rows + 1)
                    truncated = len(rows) > max_rows
                    rows = rows[:max_rows]
                trans.rollback()
        finally:
            if dialect == "sqlite":
                # query_only is a connection-level flag; reset it before the
                # connection goes back to the pool.
                conn.exec_driver_sql("PRAGMA query_only = OFF")
                conn.rollback()
    return column_names, rows, truncated


@router.post("/text-to-sql", response_model=schemas.TextToSQLResponse)
def text_to_sql_endpoint(request: schemas.TextToSQLRequest, db: Session = Depends(database.get_db)):
    """
    Accepts a natural language business question, generates the SQL using LLM,
    validates the statement against security rules, executes it safely, 
    and appends a narrative business insight explaining the findings.
    """
    dialect = db.bind.dialect.name
    
    # Step 1: Request LLM to write a SQL query
    try:
        sql_query = llm.generate_sql(request.question, dialect)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"LLM failed to translate question to SQL: {str(e)}"
        )
        
    # Step 2: Security Validation
    is_safe, error_reason = llm.validate_sql_safety(sql_query)
    if not is_safe:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"SQL security check failed: {error_reason}. Generated SQL: {sql_query}"
        )
        
    # Step 3: Safe execution inside a read-only transaction
    try:
        column_names, rows, truncated = run_read_only_query(
            db, sql_query, max_rows=settings.text_to_sql_max_rows
        )
        results_list = [
            {col: make_serializable(row[idx]) for idx, col in enumerate(column_names)}
            for row in rows
        ]
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Database execution error on generated SQL query: {str(e)}. Query attempted: {sql_query}"
        )
        
    # Step 4: Generate contextual business narrative
    try:
        insight = llm.generate_insight(results_list, request.question, truncated=truncated)
    except Exception as e:
        insight = f"Failed to generate insight summary: {str(e)}"
        
    return schemas.TextToSQLResponse(
        question=request.question,
        sql=sql_query,
        results=results_list,
        truncated=truncated,
        column_names=column_names,
        insight=insight
    )


@router.post("/generate-insight", response_model=schemas.GenerateInsightResponse)
def generate_insight_endpoint(request: schemas.GenerateInsightRequest):
    """Generates plain English narrative insights based on arbitrary data provided in the request body."""
    try:
        context_str = request.context or "custom metrics dataset"
        insight = llm.generate_insight(request.data, f"Analyze this data relating to {context_str}")
        return schemas.GenerateInsightResponse(insight=insight)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate custom business insight: {str(e)}"
        )


@router.get("/daily-insights/latest", response_model=schemas.DailyRevenueKPI)
def get_latest_daily_insight(db: Session = Depends(database.get_db)):
    """Retrieves the most recent record containing daily KPIs and automated reports."""
    latest_kpi = db.query(models.DailyRevenueKPI).order_by(models.DailyRevenueKPI.date.desc()).first()
    if not latest_kpi:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No daily insights available. Run the daily automation report script first."
        )
    return latest_kpi


REQUIRED_CSV_COLUMNS = [
    "order_date", "customer_first_name", "customer_last_name",
    "customer_email", "region", "product_name", "category",
    "price", "quantity",
]

KNOWN_STATUSES = {
    "completed": "Completed",
    "complete": "Completed",
    "pending": "Pending",
    "cancelled": "Cancelled",
    "canceled": "Cancelled",
}

CENTS = Decimal("0.01")


class CSVRowError(ValueError):
    """A problem with a specific CSV row, reported back to the user as a 400."""


def _parse_order_date(value: str, line: int) -> Tuple[datetime, bool]:
    """Returns (parsed datetime, whether the value included a time of day)."""
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M"):
        try:
            return datetime.strptime(value, fmt), True
        except ValueError:
            pass
    try:
        return datetime.strptime(value, "%Y-%m-%d"), False
    except ValueError:
        pass
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        raise CSVRowError(
            f"Row {line}: order_date '{value}' is not a valid date (expected YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)"
        )
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(timezone.utc).replace(tzinfo=None)
    return parsed, True


def _normalize_status(value: str) -> str:
    value = value.strip()
    if not value or value.lower() in ("nan", "none", "null"):
        return "Completed"
    return KNOWN_STATUSES.get(value.lower(), value)


def _unique_sku(db: Session, category: str, name: str, reserved: set) -> str:
    """Deterministic SKU derived from the product name, de-duplicated against existing SKUs."""
    digest = hashlib.sha1(name.encode("utf-8")).hexdigest()[:8].upper()
    base = f"SKU-{(category[:3] or 'GEN').upper()}-{digest}"
    candidate, suffix = base, 2
    while candidate in reserved or db.query(models.Product.id).filter(models.Product.sku == candidate).first():
        candidate = f"{base}-{suffix}"
        suffix += 1
    reserved.add(candidate)
    return candidate


def import_sales_dataframe(db: Session, df: pd.DataFrame) -> Tuple[int, int]:
    """
    Normalizes a flat sales DataFrame into regions, products, customers, orders
    and order_items. Nothing is committed here: the caller commits once at the
    end so a bad row leaves the database unchanged. New objects are linked
    through relationships rather than ids, so nothing is flushed per row and
    SQLAlchemy inserts each table in batches at commit time.

    Rows are grouped into orders by the optional `order_id` column. Without it,
    rows sharing a customer and an exact timestamp form one order, and rows
    with a date only (no time) each become their own order.

    Returns (rows imported, orders created).
    """
    has_order_id = "order_id" in df.columns
    regions: Dict[str, models.Region] = {}
    products: Dict[str, models.Product] = {}
    customers: Dict[str, models.Customer] = {}
    orders: Dict[tuple, models.Order] = {}
    reserved_skus: set = set()
    rows_added = 0

    for line, row in enumerate(df.to_dict("records"), start=2):  # line 1 is the header
        def field(name: str) -> str:
            value = row.get(name, "")
            return "" if value is None else str(value).strip()

        for col in REQUIRED_CSV_COLUMNS:
            if not field(col):
                raise CSVRowError(f"Row {line}: required value '{col}' is empty")

        try:
            price = Decimal(field("price")).quantize(CENTS)
        except InvalidOperation:
            raise CSVRowError(f"Row {line}: price '{field('price')}' is not a number")
        if not price.is_finite() or price < 0:
            raise CSVRowError(f"Row {line}: price must be zero or more")

        try:
            qty_decimal = Decimal(field("quantity"))
        except InvalidOperation:
            raise CSVRowError(f"Row {line}: quantity '{field('quantity')}' is not a number")
        if not qty_decimal.is_finite() or qty_decimal != qty_decimal.to_integral_value() or qty_decimal <= 0:
            raise CSVRowError(f"Row {line}: quantity must be a whole number greater than zero")
        qty = int(qty_decimal)

        order_date, has_time = _parse_order_date(field("order_date"), line)
        status_val = _normalize_status(field("status"))

        # Region
        region_name = field("region")
        db_region = regions.get(region_name)
        if db_region is None:
            db_region = db.query(models.Region).filter(models.Region.name == region_name).first()
            if db_region is None:
                db_region = models.Region(name=region_name)
                db.add(db_region)
            regions[region_name] = db_region

        # Product (matched by name; the CSV price is used for this line item)
        prod_name = field("product_name")
        prod_cat = field("category")
        db_product = products.get(prod_name)
        if db_product is None:
            db_product = db.query(models.Product).filter(models.Product.name == prod_name).first()
            if db_product is None:
                db_product = models.Product(
                    name=prod_name,
                    category=prod_cat,
                    price=price,
                    sku=_unique_sku(db, prod_cat, prod_name, reserved_skus),
                )
                db.add(db_product)
            products[prod_name] = db_product

        # Customer (matched by email, case-insensitively)
        cust_email = field("customer_email")
        email_key = cust_email.lower()
        db_customer = customers.get(email_key)
        if db_customer is None:
            db_customer = (
                db.query(models.Customer)
                .filter(func.lower(models.Customer.email) == email_key)
                .first()
            )
            if db_customer is None:
                db_customer = models.Customer(
                    first_name=field("customer_first_name"),
                    last_name=field("customer_last_name"),
                    email=cust_email,
                    region=db_region,
                )
                db.add(db_customer)
            customers[email_key] = db_customer

        # Order
        if has_order_id and field("order_id"):
            order_key: tuple = ("order_id", field("order_id"))
        elif has_time:
            order_key = ("timestamp", email_key, order_date)
        else:
            order_key = ("row", line)

        db_order = orders.get(order_key)
        if db_order is None:
            db_order = models.Order(
                customer=db_customer,
                order_date=order_date,
                status=status_val,
                total_amount=Decimal("0.00"),
            )
            db.add(db_order)
            orders[order_key] = db_order

        # OrderItem
        item_total = (Decimal(qty) * price).quantize(CENTS)
        db.add(models.OrderItem(
            order=db_order,
            product=db_product,
            quantity=qty,
            unit_price=price,
            total_price=item_total,
        ))
        db_order.total_amount = Decimal(db_order.total_amount) + item_total
        rows_added += 1

    return rows_added, len(orders)


@router.post("/upload-csv")
async def upload_csv_data(file: UploadFile = File(...), db: Session = Depends(database.get_db)):
    """
    Accepts a flat sales CSV file, parses it using Pandas, normalizes the data,
    and inserts records into regions, products, customers, orders, and order_items tables.
    The import is all-or-nothing: if any row is invalid, nothing is saved.
    """
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are accepted.")

    contents = await file.read()
    try:
        # Read every value as text and keep blanks as "" (not NaN) so they can
        # be validated explicitly.
        df = pd.read_csv(io.BytesIO(contents), dtype=str, keep_default_na=False)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not read CSV file: {str(e)}")

    df.columns = [str(col).strip() for col in df.columns]
    missing_cols = [col for col in REQUIRED_CSV_COLUMNS if col not in df.columns]
    if missing_cols:
        raise HTTPException(
            status_code=400,
            detail=f"CSV is missing required columns: {', '.join(missing_cols)}"
        )
    if df.empty:
        raise HTTPException(status_code=400, detail="CSV file contains no data rows.")

    try:
        rows_added, orders_created = import_sales_dataframe(db, df)
        db.commit()
    except CSVRowError as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=f"{str(e)}. No rows were imported.")
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to load CSV file: {str(e)}. No rows were imported.")

    return {
        "status": "success",
        "rows_imported": rows_added,
        "orders_created": orders_created,
        "message": "CSV data successfully imported and normalized.",
    }
