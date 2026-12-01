from fastapi import APIRouter

from app.core.config import get_settings
from app.core.database import get_connection


router = APIRouter(prefix="/api/health", tags=["health"])


@router.get("")
def health_check() -> dict:
    settings = get_settings()
    db_ok = False
    db_error = None
    if settings.is_database_configured:
        try:
            with get_connection() as conn:
                conn.execute("select 1").fetchone()
            db_ok = True
        except Exception as exc:
            db_error = str(exc)
    else:
        db_error = "DATABASE_URL is not configured"

    return {
        "status": "ok" if db_ok else "degraded",
        "database_connected": db_ok,
        "database_error": db_error,
        "supabase_auth_configured": settings.is_supabase_configured,
        "available_ai_providers": settings.available_ai_providers,
    }
