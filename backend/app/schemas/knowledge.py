from datetime import datetime
from typing import Any, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, Field


DocumentStatus = Literal["pending", "processing", "indexed", "failed"]
FileType = Literal["pdf", "txt", "md"]


class DocumentOut(BaseModel):
    id: UUID
    workspace_id: UUID
    title: str
    filename: str
    file_type: FileType
    file_size: int
    status: DocumentStatus
    error_message: Optional[str] = None
    chunk_count: int
    is_demo: bool = False
    created_at: datetime
    updated_at: datetime
    indexed_at: Optional[datetime] = None


class RetrievalQueryRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=20)


class RetrievedChunkOut(BaseModel):
    chunk_id: UUID
    document_id: UUID
    document_title: str
    filename: str
    chunk_index: int
    content: str
    metadata: dict[str, Any] = {}
    similarity: float


class RetrievalQueryResponse(BaseModel):
    query: str
    chunks: list[RetrievedChunkOut]
