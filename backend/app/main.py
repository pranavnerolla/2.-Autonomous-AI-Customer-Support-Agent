from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    routes_analytics,
    routes_customers,
    routes_dashboard,
    routes_health,
    routes_knowledge,
    routes_public_chat,
    routes_settings,
    routes_tickets,
    routes_workspace,
)
from app.core.config import get_settings
from app.core.database import close_db_pool, init_db_pool


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        init_db_pool()
    except Exception:
        # Defer DB errors to request handlers (/api/health, etc.) instead of crashing ASGI startup
        pass
    try:
        yield
    finally:
        close_db_pool()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(routes_health.router)
    app.include_router(routes_workspace.router)
    app.include_router(routes_dashboard.router)
    app.include_router(routes_customers.router)
    app.include_router(routes_tickets.router)
    app.include_router(routes_knowledge.router)
    app.include_router(routes_analytics.router)
    app.include_router(routes_settings.router)
    app.include_router(routes_public_chat.router)

    return app


app = create_app()
