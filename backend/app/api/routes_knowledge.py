from typing import Optional
from uuid import UUID
from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.api.deps import WorkspaceContext, get_workspace_context
from app.core.config import get_settings
from app.core.exceptions import NotFoundError, ValidationError
from app.schemas.knowledge import (
    DocumentOut,
    RetrievalQueryRequest,
    RetrievalQueryResponse,
)
from app.services.document_processor import DocumentProcessingError, detect_file_type
from app.services.rag_service import (
    ingest_and_index_document,
    reindex_existing_document,
    retrieve_relevant_chunks,
)


router = APIRouter(prefix="/api/knowledge", tags=["knowledge"])


@router.get("/documents", response_model=list[DocumentOut])
def list_documents(ctx: WorkspaceContext = Depends(get_workspace_context)) -> list[dict]:
    rows = ctx.conn.execute(
        """
        select id, workspace_id, title, filename, file_type, file_size, status,
               error_message, chunk_count, is_demo, created_at, updated_at, indexed_at
        from public.documents
        where workspace_id = %s
        order by created_at desc
        """,
        (str(ctx.workspace["id"]),),
    ).fetchall()
    return [dict(r) for r in rows]


@router.post("/documents", response_model=DocumentOut)
async def upload_document(
    file: UploadFile = File(...),
    title: Optional[str] = Form(default=None),
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    filename = file.filename or "document.txt"
    try:
        detect_file_type(filename)
    except DocumentProcessingError as exc:
        raise ValidationError(str(exc)) from exc

    settings = get_settings()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    raw_bytes = await file.read()
    if len(raw_bytes) > max_bytes:
        raise ValidationError(f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.")
    if len(raw_bytes) == 0:
        raise ValidationError("Uploaded file is empty.")

    doc_title = (title or "").strip() or filename.rsplit(".", 1)[0]
    return ingest_and_index_document(
        conn=ctx.conn,
        workspace_id=ctx.workspace["id"],
        uploaded_by=ctx.user.id,
        title=doc_title,
        filename=filename,
        file_bytes=raw_bytes,
    )


@router.post("/documents/{document_id}/reindex", response_model=DocumentOut)
def reindex_document(
    document_id: UUID,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    return reindex_existing_document(ctx.conn, ctx.workspace["id"], document_id)


@router.post("/reindex-all", response_model=list[DocumentOut])
def reindex_all_documents(ctx: WorkspaceContext = Depends(get_workspace_context)) -> list[dict]:
    docs = ctx.conn.execute(
        "select id from public.documents where workspace_id = %s order by created_at asc",
        (str(ctx.workspace["id"]),),
    ).fetchall()
    results = []
    for row in docs:
        results.append(reindex_existing_document(ctx.conn, ctx.workspace["id"], row["id"]))
    return results


@router.delete("/documents/{document_id}")
def delete_document(
    document_id: UUID,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    deleted = ctx.conn.execute(
        "delete from public.documents where id = %s and workspace_id = %s returning id",
        (str(document_id), str(ctx.workspace["id"])),
    ).fetchone()
    ctx.conn.commit()
    if not deleted:
        raise NotFoundError("Document not found.")
    return {"deleted": True, "id": str(document_id)}


@router.post("/retrieve", response_model=RetrievalQueryResponse)
def test_retrieval(
    payload: RetrievalQueryRequest,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    chunks = retrieve_relevant_chunks(
        conn=ctx.conn,
        workspace_id=ctx.workspace["id"],
        query=payload.query,
        top_k=payload.top_k,
    )
    return {"query": payload.query, "chunks": chunks}
