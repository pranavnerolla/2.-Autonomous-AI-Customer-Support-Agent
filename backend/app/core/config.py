from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "ResolveAI API"
    ENVIRONMENT: str = "development"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    VERCEL_URL: str = ""
    VERCEL_PROJECT_PRODUCTION_URL: str = ""

    # Supabase & PostgreSQL
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""
    DATABASE_URL: str = ""

    # AI Providers (kept strictly on backend)
    OPENAI_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    OPENAI_COMPATIBLE_BASE_URL: str = ""
    OPENAI_COMPATIBLE_API_KEY: str = ""

    # Defaults
    DEFAULT_AI_PROVIDER: str = "openai"
    DEFAULT_AI_MODEL: str = "gpt-4o-mini"
    DEFAULT_EMBEDDING_MODEL: str = "text-embedding-3-small"
    EMBEDDING_DIMENSION: int = 1536
    MAX_UPLOAD_SIZE_MB: int = 10

    @property
    def cors_origins_list(self) -> List[str]:
        origins = [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]
        for host in (self.VERCEL_URL.strip(), self.VERCEL_PROJECT_PRODUCTION_URL.strip()):
            if host:
                url = host if host.startswith("http") else f"https://{host}"
                if url not in origins:
                    origins.append(url)
        return origins

    @property
    def is_database_configured(self) -> bool:
        return bool(self.DATABASE_URL.strip())

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.SUPABASE_URL.strip() and (self.SUPABASE_ANON_KEY.strip() or self.SUPABASE_SERVICE_ROLE_KEY.strip()))

    @property
    def available_ai_providers(self) -> List[str]:
        providers: List[str] = []
        if self.OPENAI_API_KEY.strip():
            providers.append("openai")
        if self.GEMINI_API_KEY.strip():
            providers.append("gemini")
        if self.OPENAI_COMPATIBLE_BASE_URL.strip():
            providers.append("openai_compatible")
        return providers


@lru_cache
def get_settings() -> Settings:
    return Settings()
