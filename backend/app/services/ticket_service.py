import json
from typing import Any, Optional
from uuid import UUID
import psycopg

from app.core.exceptions import NotFoundError, ServiceNotConfiguredError, AIProviderError
from app.schemas.ticket import TicketUpdateRequest
from app.services.customer_service import upsert_customer
from app.services.rag_service import generate_grounded_answer, get_workspace_ai_settings


def _record_assignment(
    conn: psycopg.Connection,
    ticket_id: UUID,
    workspace_id: UUID,
    assigned_to: str,
    assigned_by: str,
    notes: str = "",
) -> None:
    conn.execute(
        """
        insert into public.ticket_assignments (ticket_id, workspace_id, assigned_to, assigned_by, notes)
        values (%s, %s, %s, %s, %s)
        """,
        (str(ticket_id), str(workspace_id), assigned_to, assigned_by, notes),
    )


def _record_escalation(
    conn: psycopg.Connection,
    ticket_id: UUID,
    workspace_id: UUID,
    reason: str,
    triggered_by: str,
    ai_confidence: Optional[float] = None,
) -> None:
    conn.execute(
        """
        insert into public.ticket_escalations (ticket_id, workspace_id, reason, triggered_by, ai_confidence, status)
        values (%s, %s, %s, %s, %s, 'open')
        """,
        (str(ticket_id), str(workspace_id), reason, triggered_by, ai_confidence),
    )


def _serialize_message(row: dict[str, Any]) -> dict[str, Any]:
    item = dict(row)
    if isinstance(item.get("sources"), str):
        item["sources"] = json.loads(item["sources"])
    item["sources"] = item.get("sources") or []
    return item


def list_tickets(
    conn: psycopg.Connection,
    workspace_id: UUID,
    status: Optional[str] = None,
    priority: Optional[str] = None,
    category: Optional[str] = None,
    search: Optional[str] = None,
    requires_human: Optional[bool] = None,
    limit: int = 50,
    offset: int = 0,
) -> dict[str, Any]:
    clauses = ["t.workspace_id = %s"]
    params: list[Any] = [str(workspace_id)]

    if status and status != "all":
        clauses.append("t.status = %s")
        params.append(status)
    if priority and priority != "all":
        clauses.append("t.priority = %s")
        params.append(priority)
    if category and category != "all":
        clauses.append("t.category = %s")
        params.append(category)
    if requires_human is not None:
        clauses.append("t.requires_human = %s")
        params.append(requires_human)
    if search and search.strip():
        q = f"%{search.strip()}%"
        clauses.append(
            "(t.subject ilike %s or t.customer_name ilike %s or t.customer_email ilike %s or cast(t.ticket_number as text) ilike %s)"
        )
        params.extend([q, q, q, q])

    where_sql = " and ".join(clauses)

    rows = conn.execute(
        f"""
        select t.*,
               (
                   select m.content
                   from public.messages m
                   where m.ticket_id = t.id
                   order by m.created_at desc
                   limit 1
               ) as last_message_preview
        from public.tickets t
        where {where_sql}
        order by
            case when t.status = 'escalated' then 0 else 1 end asc,
            t.updated_at desc
        limit %s offset %s
        """,
        (*params, limit, offset),
    ).fetchall()

    total_row = conn.execute(
        f"select count(*) as cnt from public.tickets t where {where_sql}",
        tuple(params),
    ).fetchone()

    counts_rows = conn.execute(
        """
        select status, count(*) as cnt
        from public.tickets
        where workspace_id = %s
        group by status
        """,
        (str(workspace_id),),
    ).fetchall()
    counts_by_status = {r["status"]: int(r["cnt"]) for r in counts_rows}

    return {
        "items": [dict(r) for r in rows],
        "total": int((total_row or {}).get("cnt", 0)),
        "counts_by_status": counts_by_status,
    }


def get_ticket_detail(
    conn: psycopg.Connection,
    workspace_id: UUID,
    ticket_id: UUID,
) -> dict[str, Any]:
    ticket = conn.execute(
        "select * from public.tickets where id = %s and workspace_id = %s",
        (str(ticket_id), str(workspace_id)),
    ).fetchone()
    if not ticket:
        raise NotFoundError("Ticket not found.")

    msgs = conn.execute(
        "select * from public.messages where ticket_id = %s order by created_at asc",
        (str(ticket_id),),
    ).fetchall()
    assignments = conn.execute(
        "select * from public.ticket_assignments where ticket_id = %s order by created_at desc",
        (str(ticket_id),),
    ).fetchall()
    escalations = conn.execute(
        "select * from public.ticket_escalations where ticket_id = %s order by created_at desc",
        (str(ticket_id),),
    ).fetchall()

    result = dict(ticket)
    result["messages"] = [_serialize_message(m) for m in msgs]
    result["assignments"] = [dict(a) for a in assignments]
    result["escalations"] = [dict(e) for e in escalations]
    result["last_message_preview"] = result["messages"][-1]["content"] if result["messages"] else None
    return result


def list_escalations(
    conn: psycopg.Connection,
    workspace_id: UUID,
    status: Optional[str] = None,
) -> list[dict[str, Any]]:
    clauses = ["e.workspace_id = %s"]
    params: list[Any] = [str(workspace_id)]
    if status and status != "all":
        clauses.append("e.status = %s")
        params.append(status)
    rows = conn.execute(
        f"""
        select e.*, t.ticket_number, t.subject, t.customer_name, t.customer_email, t.priority, t.category
        from public.ticket_escalations e
        inner join public.tickets t on t.id = e.ticket_id
        where {' and '.join(clauses)}
        order by e.created_at desc
        limit 100
        """,
        tuple(params),
    ).fetchall()
    return [dict(r) for r in rows]


def create_ticket_and_run_ai(
    conn: psycopg.Connection,
    workspace_id: UUID,
    customer_name: str,
    customer_email: str,
    subject: str,
    message_content: str,
    category: str = "General",
    priority: str = "medium",
    run_ai: bool = True,
) -> dict[str, Any]:
    customer = upsert_customer(conn, workspace_id, customer_name, customer_email, is_demo=False)
    ticket = conn.execute(
        """
        insert into public.tickets (
            workspace_id, customer_id, customer_name, customer_email, subject, status, priority, category, handled_by
        )
        values (%s, %s, %s, %s, %s, 'open', %s, %s, %s)
        returning *
        """,
        (
            str(workspace_id),
            str(customer["id"]),
            customer_name.strip(),
            customer_email.strip().lower(),
            subject.strip(),
            priority,
            category.strip() or "General",
            "ai" if run_ai else "unassigned",
        ),
    ).fetchone()
    assert ticket is not None
    ticket_id = ticket["id"]

    conn.execute(
        """
        insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content)
        values (%s, %s, 'customer', %s, %s)
        """,
        (str(ticket_id), str(workspace_id), customer_name.strip(), message_content.strip()),
    )
    conn.commit()

    if run_ai:
        _run_ai_turn_on_ticket(
            conn=conn,
            workspace_id=workspace_id,
            ticket_id=ticket_id,
            latest_customer_message=message_content.strip(),
        )

    return get_ticket_detail(conn, workspace_id, ticket_id)


def add_customer_reply_and_run_ai(
    conn: psycopg.Connection,
    workspace_id: UUID,
    ticket_id: UUID,
    customer_email: str,
    message_content: str,
) -> dict[str, Any]:
    ticket = conn.execute(
        "select * from public.tickets where id = %s and workspace_id = %s",
        (str(ticket_id), str(workspace_id)),
    ).fetchone()
    if not ticket:
        raise NotFoundError("Ticket not found.")
    if ticket["customer_email"].lower() != customer_email.strip().lower():
        raise NotFoundError("Ticket not found for this email address.")

    conn.execute(
        """
        insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content)
        values (%s, %s, 'customer', %s, %s)
        """,
        (str(ticket_id), str(workspace_id), ticket["customer_name"], message_content.strip()),
    )
    # If ticket was resolved/closed, reopen on new customer message
    if ticket["status"] in ("resolved", "closed"):
        conn.execute(
            "update public.tickets set status = 'open', resolved_at = null, updated_at = now() where id = %s",
            (str(ticket_id),),
        )
    else:
        conn.execute("update public.tickets set updated_at = now() where id = %s", (str(ticket_id),))
    conn.commit()

    # Only run autonomous AI if ticket is not already taken over by a human agent
    if ticket["handled_by"] != "human" and not ticket["assigned_to"]:
        _run_ai_turn_on_ticket(
            conn=conn,
            workspace_id=workspace_id,
            ticket_id=ticket_id,
            latest_customer_message=message_content.strip(),
        )

    return get_ticket_detail(conn, workspace_id, ticket_id)


def _run_ai_turn_on_ticket(
    conn: psycopg.Connection,
    workspace_id: UUID,
    ticket_id: UUID,
    latest_customer_message: str,
) -> None:
    history = conn.execute(
        "select sender_type, content from public.messages where ticket_id = %s order by created_at asc",
        (str(ticket_id),),
    ).fetchall()

    try:
        decision = generate_grounded_answer(
            conn=conn,
            workspace_id=workspace_id,
            customer_question=latest_customer_message,
            conversation_history=[dict(h) for h in history[:-1]],
        )
    except (ServiceNotConfiguredError, AIProviderError) as exc:
        # Honest fallback when AI provider isn't configured or fails: escalate to human, never fabricate!
        detail_msg = exc.detail["message"] if isinstance(exc.detail, dict) else str(exc)
        ws_settings = get_workspace_ai_settings(conn, workspace_id)
        conn.execute(
            """
            insert into public.messages (
                ticket_id, workspace_id, sender_type, sender_name, content, confidence, is_grounded
            )
            values (%s, %s, 'system', 'ResolveAI System', %s, 0.0, false)
            """,
            (
                str(ticket_id),
                str(workspace_id),
                f"Automated AI response unavailable ({detail_msg}). Ticket routed to human support queue.",
            ),
        )
        conn.execute(
            """
            update public.tickets
            set status = 'escalated',
                handled_by = 'human',
                requires_human = true,
                escalation_reason = %s,
                escalated_at = now(),
                assigned_to = coalesce(nullif(%s, ''), assigned_to),
                updated_at = now()
            where id = %s
            """,
            (
                f"AI service unavailable: {detail_msg}",
                ws_settings.get("default_assignee_email", ""),
                str(ticket_id),
            ),
        )
        _record_escalation(
            conn=conn,
            ticket_id=ticket_id,
            workspace_id=workspace_id,
            reason=f"AI service unavailable: {detail_msg}",
            triggered_by="system",
            ai_confidence=0.0,
        )
        conn.commit()
        return

    sources_json = json.dumps([s.model_dump() for s in decision.sources])
    conn.execute(
        """
        insert into public.messages (
            ticket_id, workspace_id, sender_type, sender_name, content, sources, confidence, is_grounded
        )
        values (%s, %s, 'ai', 'ResolveAI Agent', %s, %s::jsonb, %s, %s)
        """,
        (
            str(ticket_id),
            str(workspace_id),
            decision.answer,
            sources_json,
            decision.confidence,
            decision.grounded,
        ),
    )

    if decision.should_escalate:
        ws_settings = get_workspace_ai_settings(conn, workspace_id)
        default_assignee = ws_settings.get("default_assignee_email", "")
        conn.execute(
            """
            update public.tickets
            set status = 'escalated',
                handled_by = 'human',
                requires_human = true,
                escalation_reason = %s,
                escalated_at = coalesce(escalated_at, now()),
                ai_confidence = %s,
                first_response_at = coalesce(first_response_at, now()),
                assigned_to = coalesce(nullif(%s, ''), assigned_to),
                updated_at = now()
            where id = %s
            """,
            (
                decision.escalation_reason,
                decision.confidence,
                default_assignee,
                str(ticket_id),
            ),
        )
        _record_escalation(
            conn=conn,
            ticket_id=ticket_id,
            workspace_id=workspace_id,
            reason=decision.escalation_reason or "Low AI confidence or unverified answer",
            triggered_by="ai_agent",
            ai_confidence=decision.confidence,
        )
        if default_assignee:
            _record_assignment(
                conn=conn,
                ticket_id=ticket_id,
                workspace_id=workspace_id,
                assigned_to=default_assignee,
                assigned_by="ResolveAI Auto-Router",
                notes="Assigned to default escalation specialist.",
            )
    else:
        # AI answered cleanly and grounded; mark resolved by AI unless already in_progress
        conn.execute(
            """
            update public.tickets
            set status = 'resolved',
                handled_by = 'ai',
                requires_human = false,
                ai_confidence = %s,
                first_response_at = coalesce(first_response_at, now()),
                resolved_at = coalesce(resolved_at, now()),
                updated_at = now()
            where id = %s
            """,
            (decision.confidence, str(ticket_id)),
        )
    conn.commit()


def add_agent_reply(
    conn: psycopg.Connection,
    workspace_id: UUID,
    ticket_id: UUID,
    sender_name: str,
    agent_email: str,
    content: str,
    resolve_ticket: bool = False,
) -> dict[str, Any]:
    ticket = conn.execute(
        "select * from public.tickets where id = %s and workspace_id = %s",
        (str(ticket_id), str(workspace_id)),
    ).fetchone()
    if not ticket:
        raise NotFoundError("Ticket not found.")

    conn.execute(
        """
        insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content)
        values (%s, %s, 'agent', %s, %s)
        """,
        (str(ticket_id), str(workspace_id), sender_name, content.strip()),
    )

    new_status = "resolved" if resolve_ticket else "in_progress"
    conn.execute(
        """
        update public.tickets
        set status = %s,
            handled_by = 'human',
            requires_human = %s,
            assigned_to = coalesce(assigned_to, %s),
            first_response_at = coalesce(first_response_at, now()),
            resolved_at = case when %s then now() else resolved_at end,
            updated_at = now()
        where id = %s
        """,
        (new_status, not resolve_ticket, agent_email, resolve_ticket, str(ticket_id)),
    )
    if resolve_ticket:
        conn.execute(
            """
            update public.ticket_escalations
            set status = 'resolved', resolved_at = coalesce(resolved_at, now())
            where ticket_id = %s and status <> 'resolved'
            """,
            (str(ticket_id),),
        )
    conn.commit()
    return get_ticket_detail(conn, workspace_id, ticket_id)


def take_over_ticket(
    conn: psycopg.Connection,
    workspace_id: UUID,
    ticket_id: UUID,
    agent_email: str,
    agent_name: str,
) -> dict[str, Any]:
    ticket = conn.execute(
        "select * from public.tickets where id = %s and workspace_id = %s",
        (str(ticket_id), str(workspace_id)),
    ).fetchone()
    if not ticket:
        raise NotFoundError("Ticket not found.")

    conn.execute(
        """
        update public.tickets
        set status = case when status in ('open', 'escalated') then 'in_progress' else status end,
            handled_by = 'human',
            requires_human = true,
            assigned_to = %s,
            updated_at = now()
        where id = %s
        """,
        (agent_email, str(ticket_id)),
    )
    conn.execute(
        """
        update public.ticket_escalations
        set status = 'acknowledged',
            acknowledged_by = coalesce(acknowledged_by, %s),
            acknowledged_at = coalesce(acknowledged_at, now())
        where ticket_id = %s and status = 'open'
        """,
        (agent_email, str(ticket_id)),
    )
    _record_assignment(
        conn=conn,
        ticket_id=ticket_id,
        workspace_id=workspace_id,
        assigned_to=agent_email,
        assigned_by=agent_name,
        notes="Human agent took over conversation.",
    )
    conn.execute(
        """
        insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content)
        values (%s, %s, 'system', 'ResolveAI System', %s)
        """,
        (str(ticket_id), str(workspace_id), f"{agent_name} took over this conversation."),
    )
    conn.commit()
    return get_ticket_detail(conn, workspace_id, ticket_id)


def escalate_ticket(
    conn: psycopg.Connection,
    workspace_id: UUID,
    ticket_id: UUID,
    reason: str,
    actor_name: str,
) -> dict[str, Any]:
    ticket = conn.execute(
        "select * from public.tickets where id = %s and workspace_id = %s",
        (str(ticket_id), str(workspace_id)),
    ).fetchone()
    if not ticket:
        raise NotFoundError("Ticket not found.")

    conn.execute(
        """
        update public.tickets
        set status = 'escalated',
            handled_by = 'human',
            requires_human = true,
            escalation_reason = %s,
            escalated_at = coalesce(escalated_at, now()),
            resolved_at = null,
            updated_at = now()
        where id = %s
        """,
        (reason.strip(), str(ticket_id)),
    )
    _record_escalation(
        conn=conn,
        ticket_id=ticket_id,
        workspace_id=workspace_id,
        reason=reason.strip(),
        triggered_by=actor_name,
        ai_confidence=ticket.get("ai_confidence"),
    )
    conn.execute(
        """
        insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content)
        values (%s, %s, 'system', 'ResolveAI System', %s)
        """,
        (str(ticket_id), str(workspace_id), f"Escalated to human support by {actor_name}: {reason.strip()}"),
    )
    conn.commit()
    return get_ticket_detail(conn, workspace_id, ticket_id)


def update_ticket(
    conn: psycopg.Connection,
    workspace_id: UUID,
    ticket_id: UUID,
    patch: TicketUpdateRequest,
    actor_name: str,
) -> dict[str, Any]:
    ticket = conn.execute(
        "select * from public.tickets where id = %s and workspace_id = %s",
        (str(ticket_id), str(workspace_id)),
    ).fetchone()
    if not ticket:
        raise NotFoundError("Ticket not found.")

    updates: list[str] = ["updated_at = now()"]
    params: list[Any] = []

    if patch.status is not None:
        updates.append("status = %s")
        params.append(patch.status)
        if patch.status in ("resolved", "closed"):
            updates.append("resolved_at = coalesce(resolved_at, now())")
            updates.append("requires_human = false")
        elif patch.status == "open":
            updates.append("resolved_at = null")
        elif patch.status == "escalated":
            updates.append("requires_human = true")
            updates.append("escalated_at = coalesce(escalated_at, now())")

    if patch.priority is not None:
        updates.append("priority = %s")
        params.append(patch.priority)

    if patch.category is not None:
        updates.append("category = %s")
        params.append(patch.category)

    if patch.assigned_to is not None:
        clean_assignee = patch.assigned_to.strip() or None
        updates.append("assigned_to = %s")
        params.append(clean_assignee)
        if clean_assignee:
            updates.append("handled_by = 'human'")

    params.append(str(ticket_id))
    conn.execute(f"update public.tickets set {', '.join(updates)} where id = %s", tuple(params))

    if patch.assigned_to is not None and patch.assigned_to.strip() != (ticket.get("assigned_to") or ""):
        _record_assignment(
            conn=conn,
            ticket_id=ticket_id,
            workspace_id=workspace_id,
            assigned_to=patch.assigned_to.strip() or "unassigned",
            assigned_by=actor_name,
            notes="Assignment updated from inbox.",
        )

    if patch.status in ("resolved", "closed"):
        conn.execute(
            """
            update public.ticket_escalations
            set status = 'resolved', resolved_at = coalesce(resolved_at, now())
            where ticket_id = %s and status <> 'resolved'
            """,
            (str(ticket_id),),
        )

    if patch.status is not None and patch.status != ticket["status"]:
        conn.execute(
            """
            insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content)
            values (%s, %s, 'system', 'ResolveAI System', %s)
            """,
            (str(ticket_id), str(workspace_id), f"{actor_name} changed ticket status to {patch.status}."),
        )

    conn.commit()
    return get_ticket_detail(conn, workspace_id, ticket_id)
