from typing import Optional

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./analytics.db"
    gemini_api_key: Optional[str] = None
    openai_api_key: Optional[str] = None
    llm_provider: str = "gemini"  # 'gemini' or 'openai'
    # Model names are configurable because providers retire models over time.
    gemini_model: str = "gemini-3.5-flash-lite"
    openai_model: str = "gpt-4o-mini"
    # Maximum time a generated text-to-SQL query may run (PostgreSQL only).
    sql_statement_timeout_ms: int = 5000
    # Maximum rows a text-to-SQL query returns to the browser.
    text_to_sql_max_rows: int = 500
    # Maximum rows of a result set included in an LLM insight prompt.
    insight_max_rows: int = 50
    # Comma-separated browser origins allowed to call the API directly.
    # The bundled frontend uses a same-origin /api proxy and does not need this.
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    port: int = 8000
    host: str = "0.0.0.0"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
