from uuid import UUID
from fastapi import APIRouter, Depends, Query
import psycopg

from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.schemas.chat import (
    PublicChatReplyRequest,
    PublicChatStartRequest,
    PublicChatThreadResponse,
    PublicEscalateRequest,
    PublicWorkspaceInfo,
)
from app.services.ticket_service import (
    add_customer_reply_and_run_ai,
    create_ticket_and_run_ai,
    escalate_ticket,
    get_ticket_detail,
)
from app.services.workspace_service import get_workspace_by_slug


router = APIRouter(prefix="/api/public/chat", tags=["public-chat"])


def _to_thread_response(detail: dict) -> dict:
    return {
        "ticket_id": detail["id"],
        "ticket_number": detail["ticket_number"],
        "subject": detail["subject"],
        "status": detail["status"],
        "requires_human": detail["requires_human"],
        "escalation_reason": detail.get("escalation_reason"),
        "messages": detail["messages"],
    }


@router.get("/{slug}", response_model=PublicWorkspaceInfo)
def get_public_workspace(slug: str, conn: psycopg.Connection = Depends(get_db)) -> dict:
    ws = get_workspace_by_slug(conn, slug)
    cats = conn.execute(
        """
        select name from public.support_categories
        where workspace_id = %s and is_active = true
        order by name asc
        """,
        (str(ws["id"]),),
    ).fetchall()
    return {
        "id": ws["id"],
        "name": ws["name"],
        "slug": ws["slug"],
        "company_description": ws["company_description"],
        "welcome_message": ws["welcome_message"],
        "categories": [c["name"] for c in cats] or ["General"],
    }


@router.post("/{slug}/tickets", response_model=PublicChatThreadResponse)
def start_public_chat(
    slug: str,
    payload: PublicChatStartRequest,
    conn: psycopg.Connection = Depends(get_db),
) -> dict:
    ws = get_workspace_by_slug(conn, slug)
    subject = (payload.subject or "").strip() or payload.message.strip()[:80]
    cat_row = conn.execute(
        "select default_priority from public.support_categories where workspace_id = %s and name = %s",
        (str(ws["id"]), payload.category),
    ).fetchone()
    priority = cat_row["default_priority"] if cat_row else "medium"

    detail = create_ticket_and_run_ai(
        conn=conn,
        workspace_id=ws["id"],
        customer_name=payload.customer_name,
        customer_email=payload.customer_email,
        subject=subject,
        message_content=payload.message,
        category=payload.category,
        priority=priority,
        run_ai=True,
    )
    return _to_thread_response(detail)


@router.get("/{slug}/tickets/{ticket_id}", response_model=PublicChatThreadResponse)
def get_public_ticket_thread(
    slug: str,
    ticket_id: UUID,
    email: str = Query(...),
    conn: psycopg.Connection = Depends(get_db),
) -> dict:
    ws = get_workspace_by_slug(conn, slug)
    detail = get_ticket_detail(conn, ws["id"], ticket_id)
    if detail["customer_email"].lower() != email.strip().lower():
        raise NotFoundError("Conversation not found for this email.")
    return _to_thread_response(detail)


@router.post("/{slug}/tickets/{ticket_id}/messages", response_model=PublicChatThreadResponse)
def send_public_reply(
    slug: str,
    ticket_id: UUID,
    payload: PublicChatReplyRequest,
    conn: psycopg.Connection = Depends(get_db),
) -> dict:
    ws = get_workspace_by_slug(conn, slug)
    detail = add_customer_reply_and_run_ai(
        conn=conn,
        workspace_id=ws["id"],
        ticket_id=ticket_id,
        customer_email=payload.customer_email,
        message_content=payload.message,
    )
    return _to_thread_response(detail)


@router.post("/{slug}/tickets/{ticket_id}/escalate", response_model=PublicChatThreadResponse)
def request_human_handoff(
    slug: str,
    ticket_id: UUID,
    payload: PublicEscalateRequest,
    conn: psycopg.Connection = Depends(get_db),
) -> dict:
    ws = get_workspace_by_slug(conn, slug)
    detail = get_ticket_detail(conn, ws["id"], ticket_id)
    if detail["customer_email"].lower() != payload.customer_email.strip().lower():
        raise NotFoundError("Conversation not found for this email.")
    updated = escalate_ticket(
        conn=conn,
        workspace_id=ws["id"],
        ticket_id=ticket_id,
        reason=payload.reason,
        actor_name=detail["customer_name"],
    )
    return _to_thread_response(updated)
