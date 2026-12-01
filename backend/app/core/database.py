from contextlib import contextmanager
from typing import Generator, Optional, Sequence
import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.core.config import get_settings
from app.core.exceptions import ServiceNotConfiguredError


_pool: Optional[ConnectionPool] = None


def vector_literal(values: Sequence[float]) -> str:
    """Serialize a float sequence into pgvector literal syntax '[x,y,...]'."""
    return "[" + ",".join(f"{float(v):.8f}" for v in values) + "]"


def init_db_pool() -> None:
    global _pool
    settings = get_settings()
    if not settings.is_database_configured:
        return
    if _pool is None:
        _pool = ConnectionPool(
            conninfo=settings.DATABASE_URL,
            min_size=0,
            max_size=5,
            timeout=10.0,
            kwargs={"row_factory": dict_row, "prepare_threshold": None, "connect_timeout": 8},
            open=True,
        )


def close_db_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def get_connection() -> Generator[psycopg.Connection, None, None]:
    settings = get_settings()
    if not settings.is_database_configured:
        raise ServiceNotConfiguredError(
            "PostgreSQL database is not configured. Set DATABASE_URL in backend/.env.",
            code="DATABASE_NOT_CONFIGURED",
        )
    if _pool is None:
        init_db_pool()
    assert _pool is not None
    try:
        with _pool.connection() as conn:
            yield conn
    except psycopg.Error as exc:
        raise ServiceNotConfiguredError(
            f"Unable to connect to PostgreSQL database: {exc}",
            code="DATABASE_UNREACHABLE",
        ) from exc


def get_db() -> Generator[psycopg.Connection, None, None]:
    with get_connection() as conn:
        yield conn
