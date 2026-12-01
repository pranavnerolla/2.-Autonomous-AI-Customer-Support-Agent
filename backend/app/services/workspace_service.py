import re
from typing import Any
from uuid import UUID
import psycopg

from app.core.auth import AuthUser
from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.services.customer_service import upsert_customer
from app.services.rag_service import ingest_and_index_document


DEFAULT_CATEGORIES = [
    ("Billing & Invoices", "Subscription plans, invoices, and payment updates", "high"),
    ("Account & Security", "Authentication, password resets, SSO, and permissions", "medium"),
    ("Product & API", "Feature usage, integrations, webhooks, and API errors", "medium"),
    ("Refunds & Cancellations", "Refund eligibility, plan downgrades, and cancellations", "high"),
]


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug[:48] or "workspace"


def get_or_create_workspace_for_user(conn: psycopg.Connection, user: AuthUser) -> dict[str, Any]:
    existing = conn.execute(
        "select * from public.workspaces where owner_user_id = %s order by created_at asc limit 1",
        (str(user.id),),
    ).fetchone()
    if existing:
        # Ensure settings row exists
        conn.execute(
            "insert into public.workspace_settings (workspace_id) values (%s) on conflict (workspace_id) do nothing",
            (str(existing["id"]),),
        )
        conn.commit()
        return dict(existing)

    base_name = user.full_name or (user.email.split("@")[0] if user.email else "My Business")
    workspace_name = f"{base_name}'s Workspace"
    base_slug = _slugify(base_name)
    slug = f"{base_slug}-{str(user.id)[:6]}"

    settings = get_settings()
    default_provider = settings.DEFAULT_AI_PROVIDER
    default_model = settings.DEFAULT_AI_MODEL
    default_emb = settings.DEFAULT_EMBEDDING_MODEL
    if not settings.OPENAI_API_KEY.strip() and settings.GEMINI_API_KEY.strip():
        default_provider = "gemini"
        default_model = "gemini-2.5-flash"
        default_emb = "gemini-embedding-001"

    ws = conn.execute(
        """
        insert into public.workspaces (owner_user_id, name, slug, support_email, company_description)
        values (%s, %s, %s, %s, %s)
        returning *
        """,
        (
            str(user.id),
            workspace_name,
            slug,
            user.email or "",
            "AI-powered customer support workspace.",
        ),
    ).fetchone()
    assert ws is not None

    conn.execute(
        """
        insert into public.workspace_settings (workspace_id, ai_provider, ai_model, embedding_model)
        values (%s, %s, %s, %s)
        on conflict (workspace_id) do nothing
        """,
        (str(ws["id"]), default_provider, default_model, default_emb),
    )

    for cat_name, desc, priority in DEFAULT_CATEGORIES:
        conn.execute(
            """
            insert into public.support_categories (workspace_id, name, description, default_priority)
            values (%s, %s, %s, %s)
            on conflict (workspace_id, name) do nothing
            """,
            (str(ws["id"]), cat_name, desc, priority),
        )

    conn.commit()
    return dict(ws)


def get_workspace_by_slug(conn: psycopg.Connection, slug: str) -> dict[str, Any]:
    ws = conn.execute(
        "select * from public.workspaces where slug = %s",
        (slug.strip().lower(),),
    ).fetchone()
    if not ws:
        raise NotFoundError("Support workspace not found.")
    return dict(ws)


DEMO_KB_DOCS = [
    (
        "[DEMO] Refund & Cancellation Policy",
        "demo-refund-policy.md",
        b"""# Refund & Cancellation Policy (Sample Demo Document)

## 14-Day Money-Back Guarantee
Annual and monthly self-serve subscriptions are eligible for a full refund within 14 calendar days of initial purchase if requested via support.

## Plan Cancellations
Workspace admins can cancel anytime under Settings -> Billing -> Cancel Plan. Access continues through the end of the current billing cycle.

## Enterprise Contracts
Custom enterprise agreements are governed by their executed order form and require human Billing Specialist review for early termination or pro-rata credits.
""",
    ),
    (
        "[DEMO] API Keys & Webhook Security",
        "demo-api-security.md",
        b"""# API Keys & Webhook Security (Sample Demo Document)

## Zero-Downtime Key Rotation
You can generate a secondary API key in Settings -> API Keys while keeping your primary key active. Both keys remain valid for 24 hours so you can roll deployments before revoking the primary key.

## Rate Limits
Standard workspaces allow 120 requests per minute. Burst traffic returns HTTP 429 with a Retry-After header.

## Webhook Verification
All webhook deliveries include an X-ResolveAI-Signature HMAC-SHA256 header signed with your workspace webhook secret.
""",
    ),
]


def seed_demo_data_for_workspace(
    conn: psycopg.Connection,
    workspace_id: UUID,
    user_id: UUID,
) -> dict[str, Any]:
    """Insert clearly-labeled is_demo=true sample tickets and KB docs for evaluation."""
    existing_demo = conn.execute(
        "select count(*) as cnt from public.tickets where workspace_id = %s and is_demo = true",
        (str(workspace_id),),
    ).fetchone()
    if existing_demo and int(existing_demo["cnt"]) > 0:
        return {"seeded": False, "message": "Demo data already exists in this workspace."}

    docs_results = []
    for title, filename, raw_bytes in DEMO_KB_DOCS:
        doc = ingest_and_index_document(
            conn=conn,
            workspace_id=workspace_id,
            uploaded_by=user_id,
            title=title,
            filename=filename,
            file_bytes=raw_bytes,
            is_demo=True,
        )
        docs_results.append({"title": title, "status": doc["status"], "error": doc.get("error_message")})

    c1 = upsert_customer(conn, workspace_id, "[DEMO] Elena Rostova", "elena.rostova@example.com", is_demo=True)
    c2 = upsert_customer(conn, workspace_id, "[DEMO] Marcus Chen", "marcus.chen@example.com", is_demo=True)
    c3 = upsert_customer(conn, workspace_id, "[DEMO] Priya Nair", "priya.nair@example.com", is_demo=True)

    # Insert sample demo tickets spanning last 5 days
    t1 = conn.execute(
        """
        insert into public.tickets (
            workspace_id, customer_id, customer_name, customer_email, subject, status, priority, category,
            handled_by, requires_human, ai_confidence, first_response_at, resolved_at, is_demo, created_at
        )
        values (
            %s, %s, '[DEMO] Elena Rostova', 'elena.rostova@example.com',
            'How do I rotate our production API key without downtime?',
            'resolved', 'medium', 'Product & API',
            'ai', false, 0.91, now() - interval '2 days' + interval '4 seconds', now() - interval '2 days' + interval '30 seconds',
            true, now() - interval '2 days'
        )
        returning id
        """,
        (str(workspace_id), str(c1["id"])),
    ).fetchone()
    assert t1 is not None
    conn.execute(
        """
        insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content, confidence, is_grounded, created_at)
        values
            (%s, %s, 'customer', '[DEMO] Elena Rostova', 'How do I rotate our production API key without downtime?', null, null, now() - interval '2 days'),
            (%s, %s, 'ai', 'ResolveAI Agent', 'Sample demo record: Generate a secondary API key in Settings -> API Keys while keeping your primary key active for a 24-hour window before revoking the old key.', 0.91, true, now() - interval '2 days' + interval '4 seconds')
        """,
        (str(t1["id"]), str(workspace_id), str(t1["id"]), str(workspace_id)),
    )

    t2 = conn.execute(
        """
        insert into public.tickets (
            workspace_id, customer_id, customer_name, customer_email, subject, status, priority, category,
            handled_by, requires_human, escalation_reason, escalated_at, ai_confidence, first_response_at, is_demo, created_at
        )
        values (
            %s, %s, '[DEMO] Marcus Chen', 'marcus.chen@example.com',
            'Custom 99.99% enterprise SLA addendum and ACH wire billing',
            'escalated', 'urgent', 'Billing & Invoices',
            'human', true, 'Custom legal/SLA terms are not verified in the Knowledge Base (confidence 0.34 < 0.65).', now() - interval '5 hours',
            0.34, now() - interval '5 hours' + interval '3 seconds',
            true, now() - interval '5 hours'
        )
        returning id
        """,
        (str(workspace_id), str(c2["id"])),
    ).fetchone()
    assert t2 is not None
    conn.execute(
        """
        insert into public.ticket_escalations (ticket_id, workspace_id, reason, triggered_by, ai_confidence, status)
        values (%s, %s, 'Custom legal/SLA terms are not verified in the Knowledge Base (confidence 0.34 < 0.65).', 'ai_agent', 0.34, 'open')
        """,
        (str(t2["id"]), str(workspace_id)),
    )
    conn.execute(
        """
        insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content, confidence, is_grounded, created_at)
        values
            (%s, %s, 'customer', '[DEMO] Marcus Chen', 'Can we get a custom 99.99% SLA addendum and pay via ACH wire transfer?', null, null, now() - interval '5 hours'),
            (%s, %s, 'ai', 'ResolveAI Agent', 'I could not verify custom enterprise SLA addenda from our documentation, so I have escalated your request to a human support specialist.', 0.34, false, now() - interval '5 hours' + interval '3 seconds')
        """,
        (str(t2["id"]), str(workspace_id), str(t2["id"]), str(workspace_id)),
    )

    t3 = conn.execute(
        """
        insert into public.tickets (
            workspace_id, customer_id, customer_name, customer_email, subject, status, priority, category,
            handled_by, requires_human, assigned_to, ai_confidence, first_response_at, is_demo, created_at
        )
        values (
            %s, %s, '[DEMO] Priya Nair', 'priya.nair@example.com',
            'What is the refund window for self-serve plans?',
            'resolved', 'low', 'Refunds & Cancellations',
            'ai', false, null, 0.88, now() - interval '1 day' + interval '5 seconds',
            true, now() - interval '1 day'
        )
        returning id
        """,
        (str(workspace_id), str(c3["id"])),
    ).fetchone()
    assert t3 is not None
    conn.execute(
        """
        insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content, confidence, is_grounded, created_at)
        values
            (%s, %s, 'customer', '[DEMO] Priya Nair', 'What is the refund window for self-serve plans?', null, null, now() - interval '1 day'),
            (%s, %s, 'ai', 'ResolveAI Agent', 'Sample demo record: Annual and monthly self-serve subscriptions are eligible for a full refund within 14 calendar days of initial purchase.', 0.88, true, now() - interval '1 day' + interval '5 seconds')
        """,
        (str(t3["id"]), str(workspace_id), str(t3["id"]), str(workspace_id)),
    )

    conn.commit()
    return {
        "seeded": True,
        "tickets_created": 3,
        "documents": docs_results,
    }


def clear_demo_data_for_workspace(conn: psycopg.Connection, workspace_id: UUID) -> dict[str, int]:
    t_res = conn.execute(
        "delete from public.tickets where workspace_id = %s and is_demo = true returning id",
        (str(workspace_id),),
    ).fetchall()
    d_res = conn.execute(
        "delete from public.documents where workspace_id = %s and is_demo = true returning id",
        (str(workspace_id),),
    ).fetchall()
    c_res = conn.execute(
        "delete from public.customers where workspace_id = %s and is_demo = true returning id",
        (str(workspace_id),),
    ).fetchall()
    conn.commit()
    return {
        "deleted_tickets": len(t_res),
        "deleted_documents": len(d_res),
        "deleted_customers": len(c_res),
    }
