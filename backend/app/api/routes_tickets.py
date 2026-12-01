from typing import Optional
from uuid import UUID
from fastapi import APIRouter, Depends, Query

from app.api.deps import WorkspaceContext, get_workspace_context
from app.schemas.ticket import (
    AgentReplyRequest,
    TicketCreateRequest,
    TicketDetailOut,
    TicketEscalateRequest,
    TicketListResponse,
    TicketUpdateRequest,
)
from app.services.ticket_service import (
    add_agent_reply,
    create_ticket_and_run_ai,
    escalate_ticket,
    get_ticket_detail,
    list_escalations,
    list_tickets,
    take_over_ticket,
    update_ticket,
)


router = APIRouter(prefix="/api/tickets", tags=["tickets"])


@router.get("", response_model=TicketListResponse)
def get_tickets(
    status: Optional[str] = Query(default=None),
    priority: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    requires_human: Optional[bool] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    return list_tickets(
        conn=ctx.conn,
        workspace_id=ctx.workspace["id"],
        status=status,
        priority=priority,
        category=category,
        search=search,
        requires_human=requires_human,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=TicketDetailOut)
def create_ticket(
    payload: TicketCreateRequest,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    return create_ticket_and_run_ai(
        conn=ctx.conn,
        workspace_id=ctx.workspace["id"],
        customer_name=payload.customer_name,
        customer_email=payload.customer_email,
        subject=payload.subject,
        message_content=payload.message,
        category=payload.category,
        priority=payload.priority,
        run_ai=payload.run_ai,
    )


@router.get("/escalations")
def get_escalations(
    status: Optional[str] = Query(default=None),
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> list[dict]:
    return list_escalations(ctx.conn, ctx.workspace["id"], status=status)


@router.get("/{ticket_id}", response_model=TicketDetailOut)
def get_ticket(
    ticket_id: UUID,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    return get_ticket_detail(ctx.conn, ctx.workspace["id"], ticket_id)


@router.patch("/{ticket_id}", response_model=TicketDetailOut)
def patch_ticket(
    ticket_id: UUID,
    payload: TicketUpdateRequest,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    actor = ctx.user.full_name or ctx.user.email or "Agent"
    return update_ticket(ctx.conn, ctx.workspace["id"], ticket_id, payload, actor)


@router.post("/{ticket_id}/reply", response_model=TicketDetailOut)
def reply_to_ticket(
    ticket_id: UUID,
    payload: AgentReplyRequest,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    sender = payload.sender_name or ctx.user.full_name or ctx.user.email or "Support Agent"
    return add_agent_reply(
        conn=ctx.conn,
        workspace_id=ctx.workspace["id"],
        ticket_id=ticket_id,
        sender_name=sender,
        agent_email=ctx.user.email,
        content=payload.content,
        resolve_ticket=payload.resolve_ticket,
    )


@router.post("/{ticket_id}/takeover", response_model=TicketDetailOut)
def takeover_ticket_route(
    ticket_id: UUID,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    agent_name = ctx.user.full_name or ctx.user.email or "Support Agent"
    return take_over_ticket(
        conn=ctx.conn,
        workspace_id=ctx.workspace["id"],
        ticket_id=ticket_id,
        agent_email=ctx.user.email,
        agent_name=agent_name,
    )


@router.post("/{ticket_id}/escalate", response_model=TicketDetailOut)
def escalate_ticket_route(
    ticket_id: UUID,
    payload: TicketEscalateRequest,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    actor = ctx.user.full_name or ctx.user.email or "Agent"
    return escalate_ticket(
        conn=ctx.conn,
        workspace_id=ctx.workspace["id"],
        ticket_id=ticket_id,
        reason=payload.reason,
        actor_name=actor,
    )
