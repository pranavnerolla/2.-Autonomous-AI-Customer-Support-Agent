from fastapi import APIRouter, Depends

from app.api.deps import WorkspaceContext, get_workspace_context
from app.schemas.analytics import DashboardStatsResponse
from app.services.analytics_service import get_dashboard_stats


router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("", response_model=DashboardStatsResponse)
def dashboard_summary(ctx: WorkspaceContext = Depends(get_workspace_context)) -> dict:
    return get_dashboard_stats(ctx.conn, ctx.workspace["id"])
