from fastapi import APIRouter, Depends

from app.api.deps import WorkspaceContext, get_workspace_context
from app.core.config import get_settings
from app.schemas.auth import UserWorkspaceResponse, WorkspaceOut
from app.services.workspace_service import (
    clear_demo_data_for_workspace,
    seed_demo_data_for_workspace,
)


router = APIRouter(prefix="/api/workspace", tags=["workspace"])


@router.get("/me", response_model=UserWorkspaceResponse)
def get_me(ctx: WorkspaceContext = Depends(get_workspace_context)) -> UserWorkspaceResponse:
    settings = get_settings()
    providers = settings.available_ai_providers
    return UserWorkspaceResponse(
        user_id=ctx.user.id,
        email=ctx.user.email,
        full_name=ctx.user.full_name,
        workspace=WorkspaceOut(**ctx.workspace),
        ai_configured=len(providers) > 0,
        available_ai_providers=providers,
    )


@router.post("/demo-seed")
def seed_demo_data(ctx: WorkspaceContext = Depends(get_workspace_context)) -> dict:
    return seed_demo_data_for_workspace(
        conn=ctx.conn,
        workspace_id=ctx.workspace["id"],
        user_id=ctx.user.id,
    )


@router.delete("/demo-seed")
def clear_demo_data(ctx: WorkspaceContext = Depends(get_workspace_context)) -> dict:
    return clear_demo_data_for_workspace(
        conn=ctx.conn,
        workspace_id=ctx.workspace["id"],
    )
