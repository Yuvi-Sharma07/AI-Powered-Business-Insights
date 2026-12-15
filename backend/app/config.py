from typing import Optional

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./analytics.db"
    gemini_api_key: Optional[str] = None
    openai_api_key: Optional[str] = None
    llm_provider: str = "gemini"  # 'gemini' or 'openai'
    # Model names are configurable because providers retire models over time.
    gemini_model: str = "gemini-2.5-flash"
    openai_model: str = "gpt-4o-mini"
    # Maximum time a generated text-to-SQL query may run (PostgreSQL only).
    sql_statement_timeout_ms: int = 5000
    port: int = 8000
    host: str = "0.0.0.0"


settings = Settings()
