from dataclasses import dataclass
import json
from typing import Any, List, Optional
from uuid import UUID
import psycopg

from app.core.database import vector_literal
from app.core.exceptions import AIProviderError, NotFoundError, ServiceNotConfiguredError
from app.schemas.ticket import SourceReference
from app.services.ai_provider import AIProviderClient
from app.services.document_processor import (
    DocumentProcessingError,
    chunk_sections,
    detect_file_type,
    extract_text_from_bytes,
)


@dataclass
class RAGDecision:
    answer: str
    grounded: bool
    confidence: float
    sources: List[SourceReference]
    should_escalate: bool
    escalation_reason: Optional[str]


def get_workspace_ai_settings(conn: psycopg.Connection, workspace_id: UUID) -> dict[str, Any]:
    row = conn.execute(
        """
        select workspace_id, ai_provider, ai_model, embedding_model, system_prompt,
               temperature, confidence_threshold, top_k, auto_escalate_low_confidence,
               escalation_keywords, handoff_message, escalation_sla_minutes, default_assignee_email
        from public.workspace_settings
        where workspace_id = %s
        """,
        (str(workspace_id),),
    ).fetchone()
    if row:
        return dict(row)
    return {
        "ai_provider": "openai",
        "ai_model": "gpt-4o-mini",
        "embedding_model": "text-embedding-3-small",
        "system_prompt": (
            "You are a helpful, accurate enterprise customer support assistant. "
            "Answer strictly based on the provided knowledge base excerpts."
        ),
        "temperature": 0.1,
        "confidence_threshold": 0.65,
        "top_k": 5,
        "auto_escalate_low_confidence": True,
        "escalation_keywords": ["refund dispute", "legal", "lawsuit", "speak to human"],
        "handoff_message": (
            "I could not verify a complete answer from our documentation, so I have "
            "escalated your request to a human support specialist."
        ),
    }


def _embed_in_batches(
    ai_client: AIProviderClient,
    texts: List[str],
    provider: str,
    embedding_model: str,
    batch_size: int = 32,
) -> List[List[float]]:
    vectors: List[List[float]] = []
    for i in range(0, len(texts), batch_size):
        batch = texts[i : i + batch_size]
        vectors.extend(ai_client.embed_texts(batch, provider=provider, embedding_model=embedding_model))
    return vectors


def ingest_and_index_document(
    conn: psycopg.Connection,
    workspace_id: UUID,
    uploaded_by: Optional[UUID],
    title: str,
    filename: str,
    file_bytes: bytes,
    ai_client: Optional[AIProviderClient] = None,
    is_demo: bool = False,
) -> dict[str, Any]:
    """Create document record, extract & chunk text, embed, and record honest status."""
    file_type = detect_file_type(filename)
    doc = conn.execute(
        """
        insert into public.documents (
            workspace_id, title, filename, file_type, file_size, status, uploaded_by, is_demo
        )
        values (%s, %s, %s, %s, %s, 'processing', %s, %s)
        returning *
        """,
        (str(workspace_id), title.strip() or filename, filename, file_type, len(file_bytes), str(uploaded_by) if uploaded_by else None, is_demo),
    ).fetchone()
    conn.commit()
    assert doc is not None
    doc_id = doc["id"]

    return _process_and_embed_document(
        conn=conn,
        workspace_id=workspace_id,
        doc_id=doc_id,
        file_bytes=file_bytes,
        file_type=file_type,
        raw_text_override=None,
        ai_client=ai_client,
    )


def reindex_existing_document(
    conn: psycopg.Connection,
    workspace_id: UUID,
    doc_id: UUID,
    ai_client: Optional[AIProviderClient] = None,
) -> dict[str, Any]:
    doc = conn.execute(
        "select * from public.documents where id = %s and workspace_id = %s",
        (str(doc_id), str(workspace_id)),
    ).fetchone()
    if not doc:
        raise NotFoundError("Document not found in workspace")
    if not (doc.get("raw_text") or "").strip():
        conn.execute(
            """
            update public.documents
            set status = 'failed',
                error_message = 'No stored source text available to re-index. Please re-upload the file.',
                updated_at = now()
            where id = %s
            """,
            (str(doc_id),),
        )
        conn.commit()
        return dict(
            conn.execute("select * from public.documents where id = %s", (str(doc_id),)).fetchone()
        )

    conn.execute(
        "update public.documents set status = 'processing', error_message = null, updated_at = now() where id = %s",
        (str(doc_id),),
    )
    conn.commit()
    return _process_and_embed_document(
        conn=conn,
        workspace_id=workspace_id,
        doc_id=doc_id,
        file_bytes=None,
        file_type=doc["file_type"],
        raw_text_override=doc["raw_text"],
        ai_client=ai_client,
    )


def _process_and_embed_document(
    conn: psycopg.Connection,
    workspace_id: UUID,
    doc_id: UUID,
    file_bytes: Optional[bytes],
    file_type: str,
    raw_text_override: Optional[str],
    ai_client: Optional[AIProviderClient] = None,
) -> dict[str, Any]:
    client = ai_client or AIProviderClient()
    ws_settings = get_workspace_ai_settings(conn, workspace_id)

    try:
        if raw_text_override is not None:
            raw_text = raw_text_override
            sections = [{"page": None, "text": raw_text}]
        else:
            assert file_bytes is not None
            raw_text, sections = extract_text_from_bytes(file_bytes, file_type)

        # Save raw_text immediately so user can re-index later even if embedding fails now
        conn.execute(
            "update public.documents set raw_text = %s, updated_at = now() where id = %s",
            (raw_text, str(doc_id)),
        )
        conn.commit()

        chunks = chunk_sections(sections)
        vectors = _embed_in_batches(
            ai_client=client,
            texts=[c.content for c in chunks],
            provider=ws_settings["ai_provider"],
            embedding_model=ws_settings["embedding_model"],
        )

        # Replace existing chunks inside a transaction
        conn.execute("delete from public.document_chunks where document_id = %s", (str(doc_id),))
        for chunk, vec in zip(chunks, vectors):
            conn.execute(
                """
                insert into public.document_chunks (
                    document_id, workspace_id, chunk_index, content, token_count, metadata, embedding
                )
                values (%s, %s, %s, %s, %s, %s::jsonb, %s::vector)
                """,
                (
                    str(doc_id),
                    str(workspace_id),
                    chunk.chunk_index,
                    chunk.content,
                    chunk.token_count,
                    json.dumps(chunk.metadata),
                    vector_literal(vec),
                ),
            )

        updated = conn.execute(
            """
            update public.documents
            set status = 'indexed',
                error_message = null,
                chunk_count = %s,
                indexed_at = now(),
                updated_at = now()
            where id = %s
            returning *
            """,
            (len(chunks), str(doc_id)),
        ).fetchone()
        conn.commit()
        assert updated is not None
        return dict(updated)

    except (DocumentProcessingError, ServiceNotConfiguredError, AIProviderError, Exception) as exc:
        conn.rollback()
        err_msg = getattr(exc, "detail", None)
        if isinstance(err_msg, dict):
            err_text = err_msg.get("message", str(exc))
        else:
            err_text = str(exc)
        failed = conn.execute(
            """
            update public.documents
            set status = 'failed',
                error_message = %s,
                chunk_count = 0,
                updated_at = now()
            where id = %s
            returning *
            """,
            (err_text[:1000], str(doc_id)),
        ).fetchone()
        conn.commit()
        assert failed is not None
        return dict(failed)


def retrieve_relevant_chunks(
    conn: psycopg.Connection,
    workspace_id: UUID,
    query: str,
    top_k: int = 5,
    ai_client: Optional[AIProviderClient] = None,
) -> list[dict[str, Any]]:
    client = ai_client or AIProviderClient()
    ws_settings = get_workspace_ai_settings(conn, workspace_id)
    query_vec = client.embed_texts(
        [query],
        provider=ws_settings["ai_provider"],
        embedding_model=ws_settings["embedding_model"],
    )[0]

    rows = conn.execute(
        """
        select
            dc.id as chunk_id,
            dc.document_id,
            d.title as document_title,
            d.filename,
            dc.chunk_index,
            dc.content,
            dc.metadata,
            1 - (dc.embedding <=> %s::vector) as similarity
        from public.document_chunks dc
        inner join public.documents d on d.id = dc.document_id
        where dc.workspace_id = %s
          and d.status = 'indexed'
        order by dc.embedding <=> %s::vector asc
        limit %s
        """,
        (vector_literal(query_vec), str(workspace_id), vector_literal(query_vec), top_k),
    ).fetchall()
    return [dict(r) for r in rows]


def generate_grounded_answer(
    conn: psycopg.Connection,
    workspace_id: UUID,
    customer_question: str,
    conversation_history: list[dict[str, Any]],
    ai_client: Optional[AIProviderClient] = None,
) -> RAGDecision:
    client = ai_client or AIProviderClient()
    ws_settings = get_workspace_ai_settings(conn, workspace_id)
    threshold = float(ws_settings["confidence_threshold"])
    top_k = int(ws_settings["top_k"])
    auto_escalate = bool(ws_settings["auto_escalate_low_confidence"])
    handoff_message = ws_settings["handoff_message"]

    # 1. Keyword-based immediate escalation check
    lowered_q = customer_question.lower()
    for kw in ws_settings.get("escalation_keywords") or []:
        kw_clean = str(kw).strip().lower()
        if kw_clean and kw_clean in lowered_q:
            return RAGDecision(
                answer=handoff_message,
                grounded=False,
                confidence=0.0,
                sources=[],
                should_escalate=True,
                escalation_reason=f"Matched escalation keyword: '{kw_clean}'",
            )

    # 2. Check if any indexed knowledge base documents exist
    indexed_count_row = conn.execute(
        "select count(*) as cnt from public.documents where workspace_id = %s and status = 'indexed'",
        (str(workspace_id),),
    ).fetchone()
    indexed_count = int((indexed_count_row or {}).get("cnt", 0))
    if indexed_count == 0:
        return RAGDecision(
            answer=(
                "I cannot verify an answer because no knowledge base documents are currently indexed "
                "for this workspace. " + handoff_message
            ),
            grounded=False,
            confidence=0.0,
            sources=[],
            should_escalate=True,
            escalation_reason="No indexed knowledge base documents available to verify the answer.",
        )

    # 3. Retrieve relevant chunks via pgvector
    chunks = retrieve_relevant_chunks(
        conn=conn,
        workspace_id=workspace_id,
        query=customer_question,
        top_k=top_k,
        ai_client=client,
    )

    if not chunks:
        return RAGDecision(
            answer=handoff_message,
            grounded=False,
            confidence=0.0,
            sources=[],
            should_escalate=True,
            escalation_reason="No matching knowledge base excerpts were retrieved.",
        )

    top_similarity = max(float(c["similarity"]) for c in chunks)
    if auto_escalate and top_similarity < threshold:
        return RAGDecision(
            answer=(
                f"I could not verify a confident answer from our documentation "
                f"(top retrieval match {top_similarity:.2f} is below threshold {threshold:.2f}). "
                + handoff_message
            ),
            grounded=False,
            confidence=round(top_similarity, 3),
            sources=[],
            should_escalate=True,
            escalation_reason=(
                f"Insufficient knowledge base match (similarity {top_similarity:.2f} < {threshold:.2f})."
            ),
        )

    # 4. Ask configured LLM to synthesize strictly grounded response
    formatted_context = "\n\n".join(
        f"[Excerpt #{idx}] (Document: {c['document_title']}, File: {c['filename']}, Similarity: {float(c['similarity']):.3f})\n{c['content']}"
        for idx, c in enumerate(chunks)
    )
    history_text = "\n".join(
        f"{m['sender_type'].upper()}: {m['content']}" for m in conversation_history[-6:]
    )

    system_prompt = (
        f"{ws_settings['system_prompt']}\n\n"
        "STRICT GROUNDING RULES:\n"
        "1. Answer ONLY using facts explicitly stated in the provided Knowledge Base Excerpts.\n"
        "2. Never invent company policies, pricing, SLAs, refund terms, or technical steps.\n"
        "3. If the excerpts do not contain enough information to answer the question reliably, "
        "set grounded=false, should_escalate=true, explain briefly that you cannot verify the answer "
        "from the documentation, and provide a concise escalation_reason.\n"
        "4. Return a valid JSON object with exact keys:\n"
        '   "answer" (string), "grounded" (boolean), "confidence" (number 0..1), '
        '"cited_indices" (array of integer excerpt numbers used), '
        '"should_escalate" (boolean), "escalation_reason" (string or null).'
    )

    user_prompt = (
        f"Conversation history:\n{history_text or '(new conversation)'}\n\n"
        f"Customer question:\n{customer_question}\n\n"
        f"Knowledge Base Excerpts:\n{formatted_context}"
    )

    llm_result = client.complete_json(
        provider=ws_settings["ai_provider"],
        model=ws_settings["ai_model"],
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        temperature=float(ws_settings["temperature"]),
    )

    answer = str(llm_result.get("answer") or "").strip()
    grounded = bool(llm_result.get("grounded", False))
    try:
        llm_conf = max(0.0, min(1.0, float(llm_result.get("confidence", top_similarity))))
    except (TypeError, ValueError):
        llm_conf = top_similarity
    # Blend vector similarity and LLM confidence conservatively
    combined_conf = round(min(llm_conf, top_similarity) if grounded else min(llm_conf, 0.45), 3)

    cited_raw = llm_result.get("cited_indices") or []
    sources: List[SourceReference] = []
    seen_ids: set[str] = set()
    for raw_idx in cited_raw:
        if isinstance(raw_idx, int) and 0 <= raw_idx < len(chunks):
            c = chunks[raw_idx]
            cid = str(c["chunk_id"])
            if cid in seen_ids:
                continue
            seen_ids.add(cid)
            sources.append(
                SourceReference(
                    chunk_id=cid,
                    document_id=str(c["document_id"]),
                    document_title=c["document_title"],
                    filename=c["filename"],
                    excerpt=c["content"][:260] + ("..." if len(c["content"]) > 260 else ""),
                    similarity=round(float(c["similarity"]), 3),
                )
            )

    should_escalate = bool(llm_result.get("should_escalate", False)) or not grounded
    if auto_escalate and combined_conf < threshold:
        should_escalate = True

    escalation_reason = llm_result.get("escalation_reason")
    if should_escalate and not escalation_reason:
        escalation_reason = (
            "AI could not verify a complete grounded answer from the knowledge base."
            if not grounded
            else f"AI confidence ({combined_conf:.2f}) fell below threshold ({threshold:.2f})."
        )

    if not answer:
        answer = handoff_message
        should_escalate = True
        grounded = False

    if should_escalate and not grounded and handoff_message not in answer:
        answer = f"{answer}\n\n{handoff_message}"

    return RAGDecision(
        answer=answer,
        grounded=grounded and not should_escalate,
        confidence=combined_conf,
        sources=sources if grounded else [],
        should_escalate=should_escalate,
        escalation_reason=str(escalation_reason) if should_escalate else None,
    )
