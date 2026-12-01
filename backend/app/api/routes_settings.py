from uuid import UUID
from fastapi import APIRouter, Depends
import psycopg

from app.api.deps import WorkspaceContext, get_workspace_context
from app.core.config import get_settings
from app.core.exceptions import NotFoundError, ValidationError
from app.schemas.settings import (
    AIConfigUpdate,
    FullSettingsResponse,
    HandoffPreferencesUpdate,
    SupportCategoryCreate,
    SupportCategoryOut,
    SupportCategoryUpdate,
    WorkspaceProfileUpdate,
    WorkspaceSettingsOut,
)
from app.services.rag_service import get_workspace_ai_settings


router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("", response_model=FullSettingsResponse)
def get_all_settings(ctx: WorkspaceContext = Depends(get_workspace_context)) -> dict:
    settings_row = get_workspace_ai_settings(ctx.conn, ctx.workspace["id"])
    # Fetch full row including updated_at
    full_settings = ctx.conn.execute(
        "select * from public.workspace_settings where workspace_id = %s",
        (str(ctx.workspace["id"]),),
    ).fetchone()
    categories = ctx.conn.execute(
        "select * from public.support_categories where workspace_id = %s order by name asc",
        (str(ctx.workspace["id"]),),
    ).fetchall()
    app_cfg = get_settings()
    return {
        "workspace": ctx.workspace,
        "settings": dict(full_settings) if full_settings else settings_row,
        "categories": [dict(c) for c in categories],
        "available_ai_providers": app_cfg.available_ai_providers,
        "provider_status": {
            "openai": bool(app_cfg.OPENAI_API_KEY.strip()),
            "gemini": bool(app_cfg.GEMINI_API_KEY.strip()),
            "openai_compatible": bool(app_cfg.OPENAI_COMPATIBLE_BASE_URL.strip()),
        },
    }


@router.put("/profile")
def update_profile(
    payload: WorkspaceProfileUpdate,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    try:
        updated = ctx.conn.execute(
            """
            update public.workspaces
            set name = %s,
                slug = %s,
                support_email = %s,
                company_description = %s,
                welcome_message = %s,
                updated_at = now()
            where id = %s
            returning *
            """,
            (
                payload.name.strip(),
                payload.slug.strip().lower(),
                payload.support_email.strip(),
                payload.company_description.strip(),
                payload.welcome_message.strip(),
                str(ctx.workspace["id"]),
            ),
        ).fetchone()
        ctx.conn.commit()
    except psycopg.errors.UniqueViolation as exc:
        ctx.conn.rollback()
        raise ValidationError("That workspace slug is already taken. Choose another slug.") from exc
    return dict(updated)


@router.put("/ai", response_model=WorkspaceSettingsOut)
def update_ai_config(
    payload: AIConfigUpdate,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    updated = ctx.conn.execute(
        """
        update public.workspace_settings
        set ai_provider = %s,
            ai_model = %s,
            embedding_model = %s,
            system_prompt = %s,
            temperature = %s,
            confidence_threshold = %s,
            top_k = %s,
            auto_escalate_low_confidence = %s,
            updated_at = now()
        where workspace_id = %s
        returning *
        """,
        (
            payload.ai_provider,
            payload.ai_model.strip(),
            payload.embedding_model.strip(),
            payload.system_prompt.strip(),
            payload.temperature,
            payload.confidence_threshold,
            payload.top_k,
            payload.auto_escalate_low_confidence,
            str(ctx.workspace["id"]),
        ),
    ).fetchone()
    ctx.conn.commit()
    return dict(updated)


@router.put("/handoff", response_model=WorkspaceSettingsOut)
def update_handoff_preferences(
    payload: HandoffPreferencesUpdate,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    clean_keywords = [k.strip().lower() for k in payload.escalation_keywords if k.strip()]
    updated = ctx.conn.execute(
        """
        update public.workspace_settings
        set escalation_keywords = %s,
            handoff_message = %s,
            escalation_sla_minutes = %s,
            default_assignee_email = %s,
            updated_at = now()
        where workspace_id = %s
        returning *
        """,
        (
            clean_keywords,
            payload.handoff_message.strip(),
            payload.escalation_sla_minutes,
            payload.default_assignee_email.strip(),
            str(ctx.workspace["id"]),
        ),
    ).fetchone()
    ctx.conn.commit()
    return dict(updated)


@router.post("/categories", response_model=SupportCategoryOut)
def create_category(
    payload: SupportCategoryCreate,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    try:
        cat = ctx.conn.execute(
            """
            insert into public.support_categories (workspace_id, name, description, default_priority, is_active)
            values (%s, %s, %s, %s, %s)
            returning *
            """,
            (
                str(ctx.workspace["id"]),
                payload.name.strip(),
                payload.description.strip(),
                payload.default_priority,
                payload.is_active,
            ),
        ).fetchone()
        ctx.conn.commit()
    except psycopg.errors.UniqueViolation as exc:
        ctx.conn.rollback()
        raise ValidationError("A support category with this name already exists.") from exc
    return dict(cat)


@router.patch("/categories/{category_id}", response_model=SupportCategoryOut)
def update_category(
    category_id: UUID,
    payload: SupportCategoryUpdate,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    existing = ctx.conn.execute(
        "select * from public.support_categories where id = %s and workspace_id = %s",
        (str(category_id), str(ctx.workspace["id"])),
    ).fetchone()
    if not existing:
        raise NotFoundError("Support category not found.")

    updated = ctx.conn.execute(
        """
        update public.support_categories
        set name = coalesce(%s, name),
            description = coalesce(%s, description),
            default_priority = coalesce(%s, default_priority),
            is_active = coalesce(%s, is_active)
        where id = %s and workspace_id = %s
        returning *
        """,
        (
            payload.name.strip() if payload.name is not None else None,
            payload.description.strip() if payload.description is not None else None,
            payload.default_priority,
            payload.is_active,
            str(category_id),
            str(ctx.workspace["id"]),
        ),
    ).fetchone()
    ctx.conn.commit()
    return dict(updated)


@router.delete("/categories/{category_id}")
def delete_category(
    category_id: UUID,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    deleted = ctx.conn.execute(
        "delete from public.support_categories where id = %s and workspace_id = %s returning id",
        (str(category_id), str(ctx.workspace["id"])),
    ).fetchone()
    ctx.conn.commit()
    if not deleted:
        raise NotFoundError("Support category not found.")
    return {"deleted": True, "id": str(category_id)}
