from pathlib import Path
from uuid import uuid4
import pytest

from app.core.exceptions import NotFoundError
from app.schemas.customer import CustomerUpdateRequest
from app.services import customer_service


class FakeRes:
    def __init__(self, one=None, many=None):
        self._one = one
        self._many = many if many is not None else []

    def fetchone(self):
        return self._one

    def fetchall(self):
        return self._many


class CustomerFakeConn:
    def __init__(self):
        self.ws_id = uuid4()
        self.cust_id = uuid4()
        self.customer = {
            "id": self.cust_id,
            "workspace_id": self.ws_id,
            "name": "Morgan Vance",
            "email": "morgan@acme.test",
            "company": "",
            "notes": "",
            "metadata": {},
            "is_demo": False,
            "ticket_count": 2,
            "open_ticket_count": 1,
            "last_ticket_at": None,
            "created_at": "2026-12-01T00:00:00Z",
            "updated_at": "2026-12-01T00:00:00Z",
        }
        self.committed = False

    def execute(self, sql: str, params=None):
        low = " ".join(sql.lower().split())
        if low.startswith("insert into public.customers"):
            return FakeRes(one=self.customer)
        if "from public.customers c" in low and "where c.id = %s and c.workspace_id = %s" in low:
            if str(params[0]) == str(self.cust_id) and str(params[1]) == str(self.ws_id):
                return FakeRes(one=self.customer)
            return FakeRes(one=None)
        if "from public.tickets where customer_id = %s" in low:
            return FakeRes(many=[])
        if low.startswith("update public.customers"):
            if str(params[3]) != str(self.cust_id) or str(params[4]) != str(self.ws_id):
                return FakeRes(one=None)
            if params[1] is not None:
                self.customer["company"] = params[1]
            if params[2] is not None:
                self.customer["notes"] = params[2]
            return FakeRes(one={"id": self.cust_id})
        return FakeRes()

    def commit(self):
        self.committed = True


def test_customer_upsert_and_update_enforces_workspace_scope():
    conn = CustomerFakeConn()
    created = customer_service.upsert_customer(conn, conn.ws_id, "Morgan Vance", "MORGAN@ACME.TEST")
    assert created["email"] == "morgan@acme.test"

    updated = customer_service.update_customer(
        conn,
        conn.ws_id,
        conn.cust_id,
        CustomerUpdateRequest(company="Acme Corp", notes="Enterprise Tier"),
    )
    assert updated["company"] == "Acme Corp"
    assert updated["notes"] == "Enterprise Tier"
    assert conn.committed is True

    other_ws = uuid4()
    with pytest.raises(NotFoundError):
        customer_service.get_customer_detail(conn, other_ws, conn.cust_id)


def test_sql_migrations_contain_all_required_tables_and_rls():
    migration_dir = Path(__file__).resolve().parents[2] / "supabase" / "migrations"
    schema_sql = (migration_dir / "001_initial_schema.sql").read_text(encoding="utf-8").lower()

    required_tables = [
        "public.workspaces",
        "public.workspace_settings",
        "public.support_categories",
        "public.customers",
        "public.documents",
        "public.document_chunks",
        "public.tickets",
        "public.messages",
        "public.ticket_assignments",
        "public.ticket_escalations",
    ]
    for tbl in required_tables:
        assert f"create table if not exists {tbl}" in schema_sql
        assert f"alter table {tbl} enable row level security" in schema_sql
    assert "create or replace function public.match_document_chunks" in schema_sql
