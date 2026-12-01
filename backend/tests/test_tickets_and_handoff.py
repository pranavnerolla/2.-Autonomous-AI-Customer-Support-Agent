from datetime import datetime, timezone
from uuid import uuid4

from app.schemas.ticket import TicketUpdateRequest
from app.services import ticket_service, analytics_service


class FakeResult:
    def __init__(self, one=None, many=None):
        self._one = one
        self._many = many if many is not None else []

    def fetchone(self):
        return self._one

    def fetchall(self):
        return self._many


class TicketFakeConn:
    def __init__(self):
        self.ws_id = uuid4()
        self.ticket_id = uuid4()
        now = datetime.now(timezone.utc)
        self.ticket = {
            "id": self.ticket_id,
            "ticket_number": 101,
            "workspace_id": self.ws_id,
            "customer_name": "Jordan Lee",
            "customer_email": "jordan@customer.test",
            "subject": "Need SSO setup help",
            "status": "escalated",
            "priority": "high",
            "category": "Account & Security",
            "handled_by": "human",
            "requires_human": True,
            "escalation_reason": "Low confidence",
            "escalated_at": now,
            "assigned_to": None,
            "ai_confidence": 0.42,
            "first_response_at": None,
            "resolved_at": None,
            "is_demo": False,
            "created_at": now,
            "updated_at": now,
        }
        self.messages = []
        self.assignments = []
        self.escalations = []

    def execute(self, sql: str, params=None):
        low = " ".join(sql.lower().split())
        if "select * from public.tickets where id = %s" in low:
            return FakeResult(one=self.ticket)
        if "select * from public.messages where ticket_id = %s" in low:
            return FakeResult(many=self.messages)
        if "select * from public.ticket_assignments where ticket_id = %s" in low:
            return FakeResult(many=self.assignments)
        if "select * from public.ticket_escalations where ticket_id = %s" in low:
            return FakeResult(many=self.escalations)
        if low.startswith("insert into public.ticket_assignments"):
            self.assignments.append(
                {
                    "id": uuid4(),
                    "ticket_id": self.ticket_id,
                    "workspace_id": self.ws_id,
                    "assigned_to": params[2],
                    "assigned_by": params[3],
                    "notes": params[4],
                    "created_at": datetime.now(timezone.utc),
                }
            )
            return FakeResult()
        if low.startswith("insert into public.ticket_escalations"):
            self.escalations.append(
                {
                    "id": uuid4(),
                    "ticket_id": self.ticket_id,
                    "workspace_id": self.ws_id,
                    "reason": params[2],
                    "triggered_by": params[3],
                    "ai_confidence": params[4],
                    "status": "open",
                    "acknowledged_by": None,
                    "acknowledged_at": None,
                    "resolved_at": None,
                    "created_at": datetime.now(timezone.utc),
                }
            )
            return FakeResult()
        if low.startswith("update public.ticket_escalations set status = 'acknowledged'"):
            for esc in self.escalations:
                if esc["status"] == "open":
                    esc["status"] = "acknowledged"
                    esc["acknowledged_by"] = params[0]
            return FakeResult()
        if low.startswith("update public.ticket_escalations set status = 'resolved'"):
            for esc in self.escalations:
                esc["status"] = "resolved"
            return FakeResult()
        if low.startswith("insert into public.messages"):
            sender_type = "agent" if "'agent'" in low else ("system" if "'system'" in low else "customer")
            sender_name = params[2] if sender_type != "system" else "ResolveAI System"
            content = params[3] if sender_type != "system" else params[2]
            self.messages.append(
                {
                    "id": uuid4(),
                    "ticket_id": self.ticket_id,
                    "workspace_id": self.ws_id,
                    "sender_type": sender_type,
                    "sender_name": sender_name,
                    "content": content,
                    "sources": [],
                    "confidence": None,
                    "is_grounded": None,
                    "created_at": datetime.now(timezone.utc),
                }
            )
            return FakeResult()
        if "set status = case when status in ('open', 'escalated') then 'in_progress'" in low:
            self.ticket["status"] = "in_progress"
            self.ticket["assigned_to"] = params[0]
            return FakeResult()
        if "set status = %s, handled_by = 'human'" in low:
            self.ticket["status"] = params[0]
            self.ticket["requires_human"] = params[1]
            self.ticket["assigned_to"] = self.ticket["assigned_to"] or params[2]
            if params[3]:
                self.ticket["resolved_at"] = datetime.now(timezone.utc)
            return FakeResult()
        if low.startswith("update public.tickets set"):
            if "status = 'escalated'" in low:
                self.ticket["status"] = "escalated"
                self.ticket["requires_human"] = True
                self.ticket["escalation_reason"] = params[0]
            elif "status = %s" in low:
                self.ticket["status"] = params[0]
                if params[0] in ("resolved", "closed"):
                    self.ticket["requires_human"] = False
            return FakeResult()
        return FakeResult()

    def commit(self):
        pass


def test_human_takeover_and_reply_and_reopen():
    conn = TicketFakeConn()
    taken = ticket_service.take_over_ticket(
        conn=conn,
        workspace_id=conn.ws_id,
        ticket_id=conn.ticket_id,
        agent_email="support@acme.test",
        agent_name="Sam Agent",
    )
    assert taken["status"] == "in_progress"
    assert taken["assigned_to"] == "support@acme.test"
    assert any("took over" in m["content"] for m in taken["messages"])
    assert len(taken["assignments"]) == 1
    assert taken["assignments"][0]["assigned_to"] == "support@acme.test"

    escalated = ticket_service.escalate_ticket(
        conn=conn,
        workspace_id=conn.ws_id,
        ticket_id=conn.ticket_id,
        reason="Requires security team review",
        actor_name="Sam Agent",
    )
    assert escalated["status"] == "escalated"
    assert len(escalated["escalations"]) == 1
    assert escalated["escalations"][0]["status"] == "open"

    replied = ticket_service.add_agent_reply(
        conn=conn,
        workspace_id=conn.ws_id,
        ticket_id=conn.ticket_id,
        sender_name="Sam Agent",
        agent_email="support@acme.test",
        content="Here are your exact SAML ACS settings.",
        resolve_ticket=True,
    )
    assert replied["status"] == "resolved"
    assert replied["requires_human"] is False
    assert replied["escalations"][0]["status"] == "resolved"
    assert any(m["sender_type"] == "agent" for m in replied["messages"])

    reopened = ticket_service.update_ticket(
        conn=conn,
        workspace_id=conn.ws_id,
        ticket_id=conn.ticket_id,
        patch=TicketUpdateRequest(status="open"),
        actor_name="Sam Agent",
    )
    assert reopened["status"] == "open"


def test_build_date_series_fills_missing_days():
    series = analytics_service._build_date_series(7, {})
    assert len(series) == 7
    assert all(p["total"] == 0 and p["ai_resolved"] == 0 for p in series)
