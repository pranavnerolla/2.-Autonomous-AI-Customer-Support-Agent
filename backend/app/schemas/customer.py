from datetime import datetime
from typing import Any, Optional
from uuid import UUID
from pydantic import BaseModel, Field


class CustomerOut(BaseModel):
    id: UUID
    workspace_id: UUID
    name: str
    email: str
    company: str = ""
    notes: str = ""
    metadata: dict[str, Any] = {}
    is_demo: bool = False
    ticket_count: int = 0
    open_ticket_count: int = 0
    last_ticket_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class CustomerUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    company: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=2000)


class CustomerDetailResponse(CustomerOut):
    tickets: list[dict[str, Any]] = []
