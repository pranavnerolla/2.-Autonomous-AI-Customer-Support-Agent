from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import UUID
import psycopg


def _build_date_series(days: int, rows_by_day: dict[date, dict[str, Any]]) -> list[dict[str, Any]]:
    today = datetime.now(timezone.utc).date()
    start_day = today - timedelta(days=days - 1)
    series: list[dict[str, Any]] = []
    for offset in range(days):
        d = start_day + timedelta(days=offset)
        row = rows_by_day.get(d, {})
        series.append(
            {
                "date": d,
                "total": int(row.get("total", 0)),
                "ai_resolved": int(row.get("ai_resolved", 0)),
                "escalated": int(row.get("escalated", 0)),
                "human_handled": int(row.get("human_handled", 0)),
            }
        )
    return series


def get_dashboard_stats(conn: psycopg.Connection, workspace_id: UUID) -> dict[str, Any]:
    agg = conn.execute(
        """
        select
            count(*) as total_tickets,
            count(*) filter (where status in ('open', 'in_progress', 'escalated')) as open_tickets,
            count(*) filter (where status = 'escalated' or requires_human = true) as escalated_tickets,
            count(*) filter (where status in ('resolved', 'closed')) as resolved_tickets,
            count(*) filter (where status in ('resolved', 'closed') and handled_by = 'ai') as ai_resolved_tickets,
            avg(extract(epoch from (first_response_at - created_at)))
                filter (where first_response_at is not null) as avg_response_seconds
        from public.tickets
        where workspace_id = %s
        """,
        (str(workspace_id),),
    ).fetchone() or {}

    doc_agg = conn.execute(
        """
        select
            count(*) filter (where status = 'indexed') as indexed_documents,
            count(*) filter (where status = 'failed') as failed_documents
        from public.documents
        where workspace_id = %s
        """,
        (str(workspace_id),),
    ).fetchone() or {}

    total_tickets = int(agg.get("total_tickets") or 0)
    ai_resolved = int(agg.get("ai_resolved_tickets") or 0)
    ai_resolution_rate = round((ai_resolved / total_tickets) * 100, 1) if total_tickets > 0 else None

    trend_rows = conn.execute(
        """
        select
            date_trunc('day', created_at at time zone 'UTC')::date as day,
            count(*) as total,
            count(*) filter (where status in ('resolved', 'closed') and handled_by = 'ai') as ai_resolved,
            count(*) filter (where status = 'escalated' or requires_human = true) as escalated,
            count(*) filter (where handled_by = 'human') as human_handled
        from public.tickets
        where workspace_id = %s
          and created_at >= (now() at time zone 'UTC')::date - interval '13 days'
        group by 1
        order by 1 asc
        """,
        (str(workspace_id),),
    ).fetchall()
    rows_by_day = {r["day"]: r for r in trend_rows}

    recent = conn.execute(
        """
        select id, ticket_number, customer_name, customer_email, subject, status, priority,
               category, handled_by, requires_human, ai_confidence, is_demo, created_at, updated_at
        from public.tickets
        where workspace_id = %s
        order by updated_at desc
        limit 6
        """,
        (str(workspace_id),),
    ).fetchall()

    avg_resp = agg.get("avg_response_seconds")
    return {
        "total_tickets": total_tickets,
        "open_tickets": int(agg.get("open_tickets") or 0),
        "escalated_tickets": int(agg.get("escalated_tickets") or 0),
        "resolved_tickets": int(agg.get("resolved_tickets") or 0),
        "avg_response_seconds": round(float(avg_resp), 1) if avg_resp is not None else None,
        "ai_resolution_rate": ai_resolution_rate,
        "indexed_documents": int(doc_agg.get("indexed_documents") or 0),
        "failed_documents": int(doc_agg.get("failed_documents") or 0),
        "trend": _build_date_series(14, rows_by_day),
        "recent_tickets": [dict(r) for r in recent],
    }


def get_analytics_report(conn: psycopg.Connection, workspace_id: UUID, days: int = 30) -> dict[str, Any]:
    agg = conn.execute(
        """
        select
            count(*) as total_tickets,
            count(*) filter (where status in ('resolved', 'closed')) as resolved_tickets,
            count(*) filter (where handled_by = 'ai') as ai_handled_count,
            count(*) filter (where handled_by = 'human') as human_handled_count,
            count(*) filter (where handled_by = 'unassigned') as unassigned_count,
            count(*) filter (where status = 'escalated' or requires_human = true) as escalated_count,
            avg(extract(epoch from (first_response_at - created_at)))
                filter (where first_response_at is not null) as avg_first_response_seconds,
            avg(extract(epoch from (resolved_at - created_at)))
                filter (where resolved_at is not null) as avg_resolution_seconds
        from public.tickets
        where workspace_id = %s
          and created_at >= now() - (%s || ' days')::interval
        """,
        (str(workspace_id), days),
    ).fetchone() or {}

    total_tickets = int(agg.get("total_tickets") or 0)
    resolved_tickets = int(agg.get("resolved_tickets") or 0)
    resolution_rate = round((resolved_tickets / total_tickets) * 100, 1) if total_tickets > 0 else None

    trend_rows = conn.execute(
        """
        select
            date_trunc('day', created_at at time zone 'UTC')::date as day,
            count(*) as total,
            count(*) filter (where status in ('resolved', 'closed') and handled_by = 'ai') as ai_resolved,
            count(*) filter (where status = 'escalated' or requires_human = true) as escalated,
            count(*) filter (where handled_by = 'human') as human_handled
        from public.tickets
        where workspace_id = %s
          and created_at >= (now() at time zone 'UTC')::date - ((%s - 1) || ' days')::interval
        group by 1
        order by 1 asc
        """,
        (str(workspace_id), days),
    ).fetchall()
    rows_by_day = {r["day"]: r for r in trend_rows}

    issues_rows = conn.execute(
        """
        select
            category,
            count(*) as count,
            count(*) filter (where status in ('resolved', 'closed')) as resolved_count,
            count(*) filter (where status = 'escalated' or requires_human = true) as escalated_count,
            avg(extract(epoch from (first_response_at - created_at)))
                filter (where first_response_at is not null) as avg_response_seconds
        from public.tickets
        where workspace_id = %s
          and created_at >= now() - (%s || ' days')::interval
        group by category
        order by count desc, category asc
        limit 10
        """,
        (str(workspace_id), days),
    ).fetchall()

    common_issues = []
    for r in issues_rows:
        avg_r = r.get("avg_response_seconds")
        common_issues.append(
            {
                "category": r["category"],
                "count": int(r["count"]),
                "resolved_count": int(r["resolved_count"]),
                "escalated_count": int(r["escalated_count"]),
                "avg_response_seconds": round(float(avg_r), 1) if avg_r is not None else None,
            }
        )

    avg_first = agg.get("avg_first_response_seconds")
    avg_res = agg.get("avg_resolution_seconds")

    return {
        "days": days,
        "total_tickets": total_tickets,
        "resolved_tickets": resolved_tickets,
        "resolution_rate": resolution_rate,
        "ai_handled_count": int(agg.get("ai_handled_count") or 0),
        "human_handled_count": int(agg.get("human_handled_count") or 0),
        "unassigned_count": int(agg.get("unassigned_count") or 0),
        "escalated_count": int(agg.get("escalated_count") or 0),
        "avg_first_response_seconds": round(float(avg_first), 1) if avg_first is not None else None,
        "avg_resolution_seconds": round(float(avg_res), 1) if avg_res is not None else None,
        "volume_over_time": _build_date_series(days, rows_by_day),
        "common_issues": common_issues,
    }
