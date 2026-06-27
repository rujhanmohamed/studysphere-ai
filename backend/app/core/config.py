"""
Application configuration — reads all settings from environment variables.

Pydantic-settings automatically pulls values from the environment (or .env
file when running locally with `python-dotenv`).  In Docker Compose the
environment variables are injected via the `environment:` block.
"""

from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # -----------------------------------------------------------------------
    # Database
    # -----------------------------------------------------------------------
    database_url: str = "postgresql+psycopg://user:password@db:5432/studysphere"

    # -----------------------------------------------------------------------
    # JWT Auth
    # -----------------------------------------------------------------------
    jwt_secret_key: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7

    # -----------------------------------------------------------------------
    # AI / LLM
    # -----------------------------------------------------------------------
    google_gemini_api_key: str = ""
    huggingface_api_token: str = ""

    # -----------------------------------------------------------------------
    # Vector store
    # -----------------------------------------------------------------------
    vector_db_provider: str = "chroma"  # "chroma" | "qdrant"
    qdrant_url: str = ""
    qdrant_api_key: str = ""

    # -----------------------------------------------------------------------
    # Object storage
    # -----------------------------------------------------------------------
    object_storage_bucket: str = "studysphere-uploads"

    # -----------------------------------------------------------------------
    # CORS
    # -----------------------------------------------------------------------
    cors_origins: str = "http://localhost:5173"

    # -----------------------------------------------------------------------
    # Environment
    # -----------------------------------------------------------------------
    env: str = "development"  # "development" | "production"

    # -----------------------------------------------------------------------
    # Helpers
    # -----------------------------------------------------------------------
    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",")]


settings = Settings()
