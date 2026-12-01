from uuid import uuid4

from app.core.exceptions import AIProviderError
from app.services import rag_service


class FakeCursorResult:
    def __init__(self, one=None, many=None):
        self._one = one
        self._many = many if many is not None else []

    def fetchone(self):
        return self._one

    def fetchall(self):
        return self._many


class FakeConn:
    """Minimal psycopg Connection double for deterministic RAG & indexing tests."""

    def __init__(self, indexed_count: int = 1, retrieved_chunks=None):
        self.indexed_count = indexed_count
        self.retrieved_chunks = retrieved_chunks or []
        self.updates = []
        self.doc_row = {
            "id": uuid4(),
            "workspace_id": uuid4(),
            "title": "Test Policy",
            "filename": "policy.md",
            "file_type": "md",
            "file_size": 100,
            "raw_text": "",
            "status": "processing",
            "error_message": None,
            "chunk_count": 0,
            "is_demo": False,
        }

    def execute(self, sql: str, params=None):
        low = " ".join(sql.lower().split())
        if "from public.workspace_settings" in low:
            return FakeCursorResult(
                one={
                    "workspace_id": params[0],
                    "ai_provider": "openai",
                    "ai_model": "gpt-4o-mini",
                    "embedding_model": "text-embedding-3-small",
                    "system_prompt": "Answer strictly from context.",
                    "temperature": 0.1,
                    "confidence_threshold": 0.65,
                    "top_k": 5,
                    "auto_escalate_low_confidence": True,
                    "escalation_keywords": ["lawsuit", "speak to human"],
                    "handoff_message": "Escalated to a human agent.",
                    "escalation_sla_minutes": 30,
                    "default_assignee_email": "",
                }
            )
        if "count(*) as cnt from public.documents" in low:
            return FakeCursorResult(one={"cnt": self.indexed_count})
        if "from public.document_chunks dc" in low:
            return FakeCursorResult(many=self.retrieved_chunks)
        if low.startswith("insert into public.documents"):
            return FakeCursorResult(one=self.doc_row)
        if low.startswith("update public.documents set status = 'failed'"):
            self.doc_row = {
                **self.doc_row,
                "status": "failed",
                "error_message": params[0],
                "chunk_count": 0,
            }
            self.updates.append(("failed", params[0]))
            return FakeCursorResult(one=self.doc_row)
        if low.startswith("update public.documents set status = 'indexed'"):
            self.doc_row = {
                **self.doc_row,
                "status": "indexed",
                "error_message": None,
                "chunk_count": params[0],
            }
            self.updates.append(("indexed", params[0]))
            return FakeCursorResult(one=self.doc_row)
        return FakeCursorResult()

    def commit(self):
        pass

    def rollback(self):
        pass


class StubAIClient:
    def __init__(self, llm_payload=None, fail_embeddings=False):
        self.llm_payload = llm_payload or {}
        self.fail_embeddings = fail_embeddings

    def embed_texts(self, texts, provider, embedding_model):
        if self.fail_embeddings:
            raise AIProviderError("Simulated embedding provider outage")
        return [[0.01] * 1536 for _ in texts]

    def complete_json(self, provider, model, system_prompt, user_prompt, temperature=0.1):
        return self.llm_payload


def test_escalation_when_no_indexed_documents():
    conn = FakeConn(indexed_count=0)
    decision = rag_service.generate_grounded_answer(
        conn=conn,
        workspace_id=uuid4(),
        customer_question="What is your refund policy?",
        conversation_history=[],
        ai_client=StubAIClient(),
    )
    assert decision.grounded is False
    assert decision.should_escalate is True
    assert "no knowledge base documents" in decision.answer.lower()
    assert decision.sources == []


def test_escalation_on_keyword_match():
    conn = FakeConn(indexed_count=2)
    decision = rag_service.generate_grounded_answer(
        conn=conn,
        workspace_id=uuid4(),
        customer_question="I want to speak to human about my invoice",
        conversation_history=[],
        ai_client=StubAIClient(),
    )
    assert decision.should_escalate is True
    assert decision.grounded is False
    assert "speak to human" in (decision.escalation_reason or "").lower()


def test_escalation_when_similarity_below_threshold():
    chunk_id = uuid4()
    doc_id = uuid4()
    conn = FakeConn(
        indexed_count=1,
        retrieved_chunks=[
            {
                "chunk_id": chunk_id,
                "document_id": doc_id,
                "document_title": "FAQ",
                "filename": "faq.md",
                "chunk_index": 0,
                "content": "Unrelated topic.",
                "metadata": {},
                "similarity": 0.41,
            }
        ],
    )
    decision = rag_service.generate_grounded_answer(
        conn=conn,
        workspace_id=uuid4(),
        customer_question="Do you offer HIPAA BAA on starter plan?",
        conversation_history=[],
        ai_client=StubAIClient(),
    )
    assert decision.should_escalate is True
    assert decision.grounded is False
    assert decision.confidence == 0.41
    assert decision.sources == []


def test_grounded_answer_with_citations():
    chunk_id = uuid4()
    doc_id = uuid4()
    conn = FakeConn(
        indexed_count=1,
        retrieved_chunks=[
            {
                "chunk_id": chunk_id,
                "document_id": doc_id,
                "document_title": "Refund Policy",
                "filename": "refunds.md",
                "chunk_index": 0,
                "content": "Self-serve subscriptions qualify for a full refund within 14 days.",
                "metadata": {},
                "similarity": 0.92,
            }
        ],
    )
    ai = StubAIClient(
        llm_payload={
            "answer": "Self-serve plans qualify for a full refund within 14 days of purchase.",
            "grounded": True,
            "confidence": 0.94,
            "cited_indices": [0],
            "should_escalate": False,
            "escalation_reason": None,
        }
    )
    decision = rag_service.generate_grounded_answer(
        conn=conn,
        workspace_id=uuid4(),
        customer_question="What is your refund window?",
        conversation_history=[],
        ai_client=ai,
    )
    assert decision.grounded is True
    assert decision.should_escalate is False
    assert decision.confidence == 0.92
    assert len(decision.sources) == 1
    assert decision.sources[0].document_title == "Refund Policy"


def test_document_indexing_never_fakes_success_on_embedding_failure():
    conn = FakeConn()
    doc = rag_service.ingest_and_index_document(
        conn=conn,
        workspace_id=uuid4(),
        uploaded_by=uuid4(),
        title="SLA Guide",
        filename="sla.md",
        file_bytes=b"# SLA\n\n99.9% uptime target.",
        ai_client=StubAIClient(fail_embeddings=True),
    )
    assert doc["status"] == "failed"
    assert doc["chunk_count"] == 0
    assert "Simulated embedding provider outage" in (doc["error_message"] or "")
