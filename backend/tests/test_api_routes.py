from datetime import datetime, timezone
from uuid import uuid4
from fastapi.testclient import TestClient

from app.api.deps import WorkspaceContext, get_workspace_context
from app.core.auth import AuthUser
from app.main import create_app


def _make_mock_context():
    ws_id = uuid4()
    user_id = uuid4()
    now = datetime.now(timezone.utc)
    user = AuthUser(id=user_id, email="admin@acme.test", full_name="Admin User")
    workspace = {
        "id": ws_id,
        "owner_user_id": user_id,
        "name": "Acme Test Workspace",
        "slug": "acme-test",
        "support_email": "support@acme.test",
        "company_description": "Test company",
        "welcome_message": "Hello!",
        "created_at": now,
        "updated_at": now,
    }
    return WorkspaceContext(user=user, workspace=workspace, conn=None)  # type: ignore[arg-type]


def test_health_endpoint_works_without_db_configured():
    app = create_app()
    client = TestClient(app)
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert "status" in body
    assert "database_connected" in body


def test_protected_routes_require_auth():
    app = create_app()
    client = TestClient(app)
    for path in [
        "/api/workspace/me",
        "/api/dashboard",
        "/api/customers",
        "/api/tickets",
        "/api/tickets/escalations",
        "/api/knowledge/documents",
        "/api/analytics",
        "/api/settings",
    ]:
        resp = client.get(path)
        assert resp.status_code == 401


def test_public_chat_returns_503_when_db_unconfigured():
    app = create_app()
    client = TestClient(app)
    resp = client.get("/api/public/chat/acme-test")
    assert resp.status_code == 503
    assert resp.json()["detail"]["code"] == "DATABASE_NOT_CONFIGURED"


def test_knowledge_upload_validation_rejects_unsupported_and_empty_files():
    app = create_app()
    ctx = _make_mock_context()
    app.dependency_overrides[get_workspace_context] = lambda: ctx
    client = TestClient(app)

    bad_ext = client.post(
        "/api/knowledge/documents",
        files={"file": ("malware.exe", b"binary", "application/octet-stream")},
    )
    assert bad_ext.status_code == 422

    empty_txt = client.post(
        "/api/knowledge/documents",
        files={"file": ("empty.txt", b"", "text/plain")},
    )
    assert empty_txt.status_code == 422


def test_workspace_me_and_settings_validation():
    app = create_app()
    ctx = _make_mock_context()
    app.dependency_overrides[get_workspace_context] = lambda: ctx
    client = TestClient(app)

    me_resp = client.get("/api/workspace/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["workspace"]["slug"] == "acme-test"

    bad_slug = client.put(
        "/api/settings/profile",
        json={"name": "Acme", "slug": "INVALID SLUG!", "support_email": "a@b.com"},
    )
    assert bad_slug.status_code == 422

    bad_threshold = client.put(
        "/api/settings/ai",
        json={
            "ai_provider": "openai",
            "ai_model": "gpt-4o-mini",
            "embedding_model": "text-embedding-3-small",
            "system_prompt": "Valid system prompt text here.",
            "temperature": 0.1,
            "confidence_threshold": 1.8,
            "top_k": 5,
            "auto_escalate_low_confidence": True,
        },
    )
    assert bad_threshold.status_code == 422
