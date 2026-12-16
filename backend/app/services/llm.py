import re
import logging
from typing import Optional, List, Dict, Any
from app.config import settings

logger = logging.getLogger("app.services.llm")

PLACEHOLDER_KEY_VALUES = {"", "none", "null", "changeme", "change_me", "xxx"}


def configured_key(value: Optional[str]) -> Optional[str]:
    """
    Returns the API key, or None when it is missing or still a placeholder
    copied from .env.example (e.g. "your_gemini_api_key_here"), so the app
    uses demo mode instead of failing on every request.
    """
    if value is None:
        return None
    key = value.strip().strip('"').strip("'")
    if key.lower() in PLACEHOLDER_KEY_VALUES or key.lower().startswith("your_"):
        return None
    return key


GEMINI_API_KEY = configured_key(settings.gemini_api_key)
OPENAI_API_KEY = configured_key(settings.openai_api_key)

# Initialize clients if keys exist
gemini_available = False
openai_available = False
gemini_client = None
openai_client = None

if GEMINI_API_KEY:
    try:
        from google import genai
        from google.genai import types as genai_types

        gemini_client = genai.Client(api_key=GEMINI_API_KEY)
        gemini_available = True
        logger.info("Gemini LLM service initialized successfully.")
    except Exception as e:
        logger.error(f"Failed to initialize Gemini client: {e}")

if OPENAI_API_KEY:
    try:
        from openai import OpenAI

        openai_client = OpenAI(api_key=OPENAI_API_KEY)
        openai_available = True
        logger.info("OpenAI LLM service initialized successfully.")
    except Exception as e:
        logger.error(f"Failed to initialize OpenAI client: {e}")


def clean_sql_query(sql: str) -> str:
    """
    Cleans markdown formatting and leading/trailing whitespace from LLM SQL output.
    """
    # Remove markdown code block fences if present
    sql = re.sub(r"```sql\s*", "", sql, flags=re.IGNORECASE)
    sql = re.sub(r"```\s*", "", sql)
    # Remove surrounding whitespace
    return sql.strip()


# Statements that mutate state or change session/database configuration.
FORBIDDEN_KEYWORDS = [
    "INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "TRUNCATE", "CREATE",
    "GRANT", "REVOKE", "INTO", "EXEC", "EXECUTE", "COPY", "MERGE",
    "DATABASE", "ATTACH", "DETACH", "PRAGMA", "VACUUM", "REINDEX", "CALL",
    "DO", "LOCK", "SET", "RESET", "LISTEN", "NOTIFY", "UNLISTEN", "LOAD",
]

# Functions that can read server files, sleep, signal other backends or
# reach other databases even from inside a SELECT.
FORBIDDEN_FUNCTIONS = [
    "pg_sleep", "pg_sleep_for", "pg_sleep_until", "pg_read_file",
    "pg_read_binary_file", "pg_ls_dir", "pg_stat_file", "pg_terminate_backend",
    "pg_cancel_backend", "pg_reload_conf", "pg_rotate_logfile", "set_config",
    "lo_import", "lo_export", "lo_get", "lo_put", "dblink", "dblink_exec",
    "load_extension", "query_to_xml", "pg_advisory_lock", "pg_advisory_xact_lock",
]

_STRING_LITERAL = re.compile(r"'(?:[^']|'')*'")
_QUOTED_IDENTIFIER = re.compile(r'"(?:[^"]|"")*"')


def _strip_comments(sql: str) -> str:
    sql = re.sub(r"/\*.*?\*/", " ", sql, flags=re.DOTALL)
    return re.sub(r"--[^\n]*", " ", sql)


def validate_sql_safety(sql: str) -> tuple[bool, Optional[str]]:
    """
    Validates if the generated SQL query is safe to execute.
    Returns (is_safe, error_reason).

    This is a first line of defence only: the query is additionally executed
    inside a read-only transaction (see run_read_only_query).
    """
    # Keyword checks ignore the contents of string literals and quoted
    # identifiers, so values such as 'Reset Button' or an alias such as
    # "Update Count" are not rejected.
    without_literals = _STRING_LITERAL.sub("''", clean_sql_query(sql))
    without_literals = _QUOTED_IDENTIFIER.sub('""', without_literals)
    without_literals = _strip_comments(without_literals).strip()

    # Only a single statement is allowed (a trailing semicolon is fine).
    if ";" in without_literals.rstrip().rstrip(";"):
        return False, "Only a single SQL statement is allowed"

    first_word = re.match(r"\w*", without_literals).group(0).upper()
    if first_word not in ("SELECT", "WITH"):
        return False, "Query must start with SELECT or WITH (only read-only operations allowed)"

    for kw in FORBIDDEN_KEYWORDS:
        if re.search(rf"\b{kw}\b", without_literals, re.IGNORECASE):
            return False, f"Query contains forbidden keyword: {kw}"

    for fn in FORBIDDEN_FUNCTIONS:
        if re.search(rf"\b{fn}\s*\(", without_literals, re.IGNORECASE):
            return False, f"Query calls forbidden function: {fn}"

    if re.search(r"\bFOR\s+(UPDATE|SHARE|NO\s+KEY\s+UPDATE|KEY\s+SHARE)\b", without_literals, re.IGNORECASE):
        return False, "Row-locking clauses are not allowed"

    return True, None


def _call_gemini(prompt: str, system_instruction: Optional[str]) -> str:
    response = gemini_client.models.generate_content(
        model=settings.gemini_model,
        contents=prompt,
        config=genai_types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=0.2,
        ),
    )
    if not response.text:
        raise RuntimeError("Gemini returned an empty response")
    return response.text


def _call_openai(prompt: str, system_instruction: Optional[str]) -> str:
    sys_instruct = system_instruction or "You are a helpful business analytics assistant."
    response = openai_client.chat.completions.create(
        model=settings.openai_model,
        messages=[
            {"role": "system", "content": sys_instruct},
            {"role": "user", "content": prompt}
        ],
        temperature=0.2
    )
    content = response.choices[0].message.content
    if not content:
        raise RuntimeError("OpenAI returned an empty response")
    return content


PROVIDER_NAMES = {"gemini": "Gemini", "openai": "OpenAI"}


def call_llm(prompt: str, system_instruction: Optional[str] = None) -> str:
    """
    Calls the provider chosen by LLM_PROVIDER, falling back to the other
    configured provider if it fails. If every configured provider fails, the
    raised error names each provider and its error, so a fallback failure does
    not hide the original one. With no keys configured, returns demo responses.
    """
    callers = {"gemini": _call_gemini, "openai": _call_openai}
    available = {"gemini": gemini_available, "openai": openai_available}

    preferred = settings.llm_provider.strip().lower()
    order = [preferred] + [name for name in callers if name != preferred]

    errors = []
    for name in order:
        if not available.get(name):
            continue
        try:
            return callers[name](prompt, system_instruction)
        except Exception as e:
            logger.error(f"{PROVIDER_NAMES[name]} generation error: {e}")
            errors.append(f"{PROVIDER_NAMES[name]}: {e}")

    if errors:
        raise RuntimeError(" | ".join(errors))

    # Fallback when no API keys are available
    logger.warning("No functional LLM provider available. Returning mock response.")
    return get_mock_llm_response(prompt)


def generate_sql(question: str, db_dialect: str) -> str:
    """
    Translates user query into SQL based on the database schema and dialect.
    """
    system_instruction = f"""You are a database expert translating natural language questions into safe, executable {db_dialect} SQL.
The database schema consists of these tables:

1. Table: regions
   Columns:
   - id: INTEGER PRIMARY KEY
   - name: VARCHAR(255) UNIQUE (e.g. 'North', 'South', 'East', 'West', 'Central')

2. Table: products
   Columns:
   - id: INTEGER PRIMARY KEY
   - name: VARCHAR(255)
   - category: VARCHAR(255) (e.g. 'Electronics', 'Clothing', 'Office Supplies', 'Furniture')
   - price: NUMERIC(10, 2)
   - sku: VARCHAR(50) UNIQUE

3. Table: customers
   Columns:
   - id: INTEGER PRIMARY KEY
   - first_name: VARCHAR(255)
   - last_name: VARCHAR(255)
   - email: VARCHAR(255) UNIQUE
   - region_id: INTEGER (FOREIGN KEY -> regions.id)
   - created_at: TIMESTAMP

4. Table: orders
   Columns:
   - id: INTEGER PRIMARY KEY
   - customer_id: INTEGER (FOREIGN KEY -> customers.id)
   - order_date: TIMESTAMP
   - status: VARCHAR(50) (e.g. 'Completed', 'Pending', 'Cancelled')
   - total_amount: NUMERIC(12, 2)

5. Table: order_items
   Columns:
   - id: INTEGER PRIMARY KEY
   - order_id: INTEGER (FOREIGN KEY -> orders.id)
   - product_id: INTEGER (FOREIGN KEY -> products.id)
   - quantity: INTEGER
   - unit_price: NUMERIC(10, 2)
   - total_price: NUMERIC(12, 2)

6. Table: daily_revenue_kpis (Stores daily summarized KPIs)
   Columns:
   - date: DATE PRIMARY KEY
   - total_revenue: NUMERIC(12, 2)
   - order_count: INTEGER
   - anomaly_detected: BOOLEAN
   - anomaly_score: FLOAT
   - summary_report: TEXT

Rules:
1. ONLY return the raw, plain SQL query. Do NOT wrap the query in code fences like ```sql. No comments, no explanations, just SQL.
2. The query MUST be a single SELECT statement (a WITH ... SELECT common table expression is allowed). Writing or editing data is strictly forbidden.
3. Write clean {db_dialect}-compatible SQL. 
   - For formatting dates (e.g. Year-Month 'YYYY-MM'):
     * If PostgreSQL: use TO_CHAR(order_date, 'YYYY-MM')
     * If SQLite: use strftime('%Y-%m', order_date)
   - For extracting date parts:
     * If PostgreSQL: EXTRACT(QUARTER FROM order_date) or EXTRACT(MONTH FROM order_date)
     * If SQLite: (CAST(strftime('%m', order_date) AS INTEGER) + 2) / 3 for quarter
4. Limit the result set to a maximum of 100 rows unless explicitly specified.
"""

    prompt = f"Convert this question into a {db_dialect} SQL query: '{question}'"
    raw_sql = call_llm(prompt, system_instruction)
    return clean_sql_query(raw_sql)


# Upper bound on the size of data pasted into a prompt, to keep requests
# within model context limits and cost predictable.
MAX_PROMPT_DATA_CHARS = 12000


def summarize_data_for_prompt(data: Any, truncated: bool = False) -> str:
    """Renders data for a prompt, keeping at most settings.insight_max_rows rows."""
    note = ""
    if isinstance(data, list):
        total = len(data)
        if total > settings.insight_max_rows:
            data = data[: settings.insight_max_rows]
            note = f"(Showing the first {settings.insight_max_rows} of {total}{'+' if truncated else ''} rows.)"
        elif truncated:
            note = f"(Showing the first {total} rows; more rows matched.)"
    text = str(data)
    if len(text) > MAX_PROMPT_DATA_CHARS:
        text = text[:MAX_PROMPT_DATA_CHARS] + " ..."
        note = note or "(Data truncated.)"
    return f"{text}\n{note}" if note else text


def generate_insight(data: Any, question: str, truncated: bool = False) -> str:
    """
    Generates a brief business insight explaining the tabular data query results.
    """
    system_instruction = "You are a senior data analyst and business intelligence consultant."
    prompt = f"""Given the following question asked by a business user:
"{question}"

And the resulting dataset returned from the database:
{summarize_data_for_prompt(data, truncated)}

Write a professional, plain-English summary of these findings. Highlight key trends, important observations, or business recommendations. Keep it under 4 sentences, focusing on actionable business insights."""

    return call_llm(prompt, system_instruction).strip()


def format_recent_anomalies(days: List[Dict[str, Any]], limit: int = 5) -> str:
    """Lists the most recent days flagged as anomalies (not just the most recent days)."""
    flagged = [d for d in days if d.get("is_anomaly")]
    flagged.sort(key=lambda d: d["date"])
    if not flagged:
        return "None"
    return "\n".join(
        f"- {d['date']}: revenue ${float(d['total_amount']):,.2f} (z-score {float(d['z_score']):+.2f})"
        for d in flagged[-limit:]
    )


def generate_daily_summary(kpis: Dict[str, Any], anomalies: List[Dict[str, Any]]) -> str:
    """
    Generates a daily GenAI summary of business metrics, anomalies, and trends.
    """
    system_instruction = "You are an executive business writer specialized in daily sales reports."
    prompt = f"""Generate a daily business summary report. Here is the metadata for yesterday's KPIs:
- Date: {kpis.get('date')}
- Revenue: ${kpis.get('total_revenue'):,.2f}
- Orders: {kpis.get('order_count')}
- Average Order Value (AOV): ${kpis.get('aov', 0):,.2f}

Anomalies detected in recent history:
{format_recent_anomalies(anomalies)}

Write a concise, executive sales report. Describe how sales did yesterday, note if any anomalies or outliers were detected, and offer a business recommendation for inventory or regional focus. Format the output with clear professional structure (under 150 words)."""

    return call_llm(prompt, system_instruction).strip()


def get_mock_llm_response(prompt: str) -> str:
    """
    Returns mock responses for testing and local running when API keys are absent.
    """
    p_lower = prompt.lower()
    
    # Check if this is a SQL generation request
    if "convert this question" in p_lower:
        # Match typical questions to mock working SQL
        if "region" in p_lower:
            return """SELECT r.name as region_name, SUM(oi.total_price) as revenue 
                      FROM regions r 
                      JOIN customers c ON c.region_id = r.id 
                      JOIN orders o ON o.customer_id = c.id 
                      JOIN order_items oi ON oi.order_id = o.id 
                      WHERE o.status = 'Completed' 
                      GROUP BY r.name 
                      ORDER BY revenue DESC;"""
        elif "product" in p_lower:
            return """SELECT p.name, SUM(oi.quantity) as total_sold, SUM(oi.total_price) as revenue 
                      FROM products p 
                      JOIN order_items oi ON oi.product_id = p.id 
                      GROUP BY p.name 
                      ORDER BY revenue DESC 
                      LIMIT 5;"""
        elif "monthly" in p_lower or "trend" in p_lower:
            # Dialect sensitive mock
            if "sqlite" in p_lower:
                return """SELECT strftime('%Y-%m', o.order_date) as month, SUM(o.total_amount) as revenue 
                          FROM orders o 
                          WHERE o.status = 'Completed' 
                          GROUP BY month 
                          ORDER BY month;"""
            else:
                return """SELECT TO_CHAR(o.order_date, 'YYYY-MM') as month, SUM(o.total_amount) as revenue 
                          FROM orders o 
                          WHERE o.status = 'Completed' 
                          GROUP BY month 
                          ORDER BY month;"""
        # Default fallback query
        return "SELECT * FROM products LIMIT 5;"
        
    # Check if this is a general insight request
    if "question asked by a business user" in p_lower:
        return "Our sales analysis shows stable performance. The products listed represent our key drivers. We recommend optimizing inventory levels to meet sustained demand across all active product categories."

    # Check if this is a daily summary request
    if "daily business summary report" in p_lower:
        return "Daily Sales Report: Yesterday saw steady performance with stable transaction volumes. Average Order Value remains healthy. No significant statistical revenue anomalies were detected in the recent period. We recommend focusing marketing outreach on products with higher profit margins to boost total overall yield."
        
    return "Demo Mode: Set GEMINI_API_KEY or OPENAI_API_KEY environment variable to generate live insights."
