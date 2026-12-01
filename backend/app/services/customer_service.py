from typing import Any, Optional
from uuid import UUID
import psycopg

from app.core.exceptions import NotFoundError
from app.schemas.customer import CustomerUpdateRequest


def upsert_customer(
    conn: psycopg.Connection,
    workspace_id: UUID,
    name: str,
    email: str,
    is_demo: bool = False,
) -> dict[str, Any]:
    clean_email = email.strip().lower()
    clean_name = name.strip() or clean_email
    row = conn.execute(
        """
        insert into public.customers (workspace_id, name, email, is_demo)
        values (%s, %s, %s, %s)
        on conflict (workspace_id, email)
        do update set
            name = case when excluded.name <> '' then excluded.name else public.customers.name end,
            updated_at = now()
        returning *
        """,
        (str(workspace_id), clean_name, clean_email, is_demo),
    ).fetchone()
    assert row is not None
    return dict(row)


def list_customers(
    conn: psycopg.Connection,
    workspace_id: UUID,
    search: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
) -> list[dict[str, Any]]:
    clauses = ["c.workspace_id = %s"]
    params: list[Any] = [str(workspace_id)]
    if search and search.strip():
        q = f"%{search.strip()}%"
        clauses.append("(c.name ilike %s or c.email ilike %s or c.company ilike %s)")
        params.extend([q, q, q])

    where_sql = " and ".join(clauses)
    rows = conn.execute(
        f"""
        select
            c.*,
            count(t.id) as ticket_count,
            count(t.id) filter (where t.status in ('open', 'in_progress', 'escalated')) as open_ticket_count,
            max(t.created_at) as last_ticket_at
        from public.customers c
        left join public.tickets t on t.customer_id = c.id
        where {where_sql}
        group by c.id
        order by coalesce(max(t.created_at), c.updated_at) desc
        limit %s offset %s
        """,
        (*params, limit, offset),
    ).fetchall()
    return [dict(r) for r in rows]


def get_customer_detail(
    conn: psycopg.Connection,
    workspace_id: UUID,
    customer_id: UUID,
) -> dict[str, Any]:
    row = conn.execute(
        """
        select
            c.*,
            count(t.id) as ticket_count,
            count(t.id) filter (where t.status in ('open', 'in_progress', 'escalated')) as open_ticket_count,
            max(t.created_at) as last_ticket_at
        from public.customers c
        left join public.tickets t on t.customer_id = c.id
        where c.id = %s and c.workspace_id = %s
        group by c.id
        """,
        (str(customer_id), str(workspace_id)),
    ).fetchone()
    if not row:
        raise NotFoundError("Customer record not found.")

    tickets = conn.execute(
        """
        select id, ticket_number, subject, status, priority, category, handled_by, created_at, updated_at
        from public.tickets
        where customer_id = %s and workspace_id = %s
        order by created_at desc
        """,
        (str(customer_id), str(workspace_id)),
    ).fetchall()

    result = dict(row)
    result["tickets"] = [dict(t) for t in tickets]
    return result


def update_customer(
    conn: psycopg.Connection,
    workspace_id: UUID,
    customer_id: UUID,
    patch: CustomerUpdateRequest,
) -> dict[str, Any]:
    updated = conn.execute(
        """
        update public.customers
        set name = coalesce(%s, name),
            company = coalesce(%s, company),
            notes = coalesce(%s, notes),
            updated_at = now()
        where id = %s and workspace_id = %s
        returning id
        """,
        (
            patch.name.strip() if patch.name is not None else None,
            patch.company.strip() if patch.company is not None else None,
            patch.notes.strip() if patch.notes is not None else None,
            str(customer_id),
            str(workspace_id),
        ),
    ).fetchone()
    if not updated:
        raise NotFoundError("Customer record not found.")
    conn.commit()
    return get_customer_detail(conn, workspace_id, customer_id)
