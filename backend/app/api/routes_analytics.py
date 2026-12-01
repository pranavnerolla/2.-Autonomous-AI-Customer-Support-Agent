from fastapi import APIRouter, Depends, Query

from app.api.deps import WorkspaceContext, get_workspace_context
from app.schemas.analytics import AnalyticsResponse
from app.services.analytics_service import get_analytics_report


router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("", response_model=AnalyticsResponse)
def analytics_overview(
    days: int = Query(default=30, ge=7, le=90),
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    return get_analytics_report(ctx.conn, ctx.workspace["id"], days=days)
