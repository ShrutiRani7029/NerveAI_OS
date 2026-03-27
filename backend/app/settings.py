from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    backend_port: int = 8000
    database_url: str = "postgresql+asyncpg://nerveai:nerveai@localhost:5432/nerveai"
    redis_url: str = "redis://localhost:6379/0"

    auth_jwt_secret: str = "dev-change-me"

    openai_api_key: str | None = None
    groq_api_key: str | None = None
    ai_provider: str = "openai"
    ai_model: str = "gpt-4o-mini"

    next_public_api_base: str = "http://localhost:8000"
    next_public_socket_url: str = "http://localhost:8000"


settings = Settings()

