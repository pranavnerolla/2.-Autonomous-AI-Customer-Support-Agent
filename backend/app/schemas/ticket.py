from datetime import datetime
from typing import Any, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field


TicketStatus = Literal["open", "in_progress", "escalated", "resolved", "closed"]
TicketPriority = Literal["low", "medium", "high", "urgent"]
HandledBy = Literal["ai", "human", "unassigned"]
SenderType = Literal["customer", "ai", "agent", "system"]


class SourceReference(BaseModel):
    chunk_id: str
    document_id: str
    document_title: str
    filename: str
    excerpt: str
    similarity: float


class MessageOut(BaseModel):
    id: UUID
    ticket_id: UUID
    sender_type: SenderType
    sender_name: str
    content: str
    sources: list[SourceReference] = []
    confidence: Optional[float] = None
    is_grounded: Optional[bool] = None
    created_at: datetime


class TicketAssignmentOut(BaseModel):
    id: UUID
    ticket_id: UUID
    assigned_to: str
    assigned_by: str
    notes: str = ""
    created_at: datetime


class TicketEscalationOut(BaseModel):
    id: UUID
    ticket_id: UUID
    reason: str
    triggered_by: str
    ai_confidence: Optional[float] = None
    status: Literal["open", "acknowledged", "resolved"]
    acknowledged_by: Optional[str] = None
    acknowledged_at: Optional[datetime] = None
    resolved_at: Optional[datetime] = None
    created_at: datetime


class TicketSummaryOut(BaseModel):
    id: UUID
    ticket_number: int
    customer_id: Optional[UUID] = None
    customer_name: str
    customer_email: str
    subject: str
    status: TicketStatus
    priority: TicketPriority
    category: str
    handled_by: HandledBy
    requires_human: bool
    escalation_reason: Optional[str] = None
    escalated_at: Optional[datetime] = None
    assigned_to: Optional[str] = None
    ai_confidence: Optional[float] = None
    first_response_at: Optional[datetime] = None
    resolved_at: Optional[datetime] = None
    is_demo: bool = False
    created_at: datetime
    updated_at: datetime
    last_message_preview: Optional[str] = None


class TicketDetailOut(TicketSummaryOut):
    messages: list[MessageOut] = []
    assignments: list[TicketAssignmentOut] = []
    escalations: list[TicketEscalationOut] = []


class AgentReplyRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=8000)
    sender_name: Optional[str] = Field(default=None, max_length=120)
    resolve_ticket: bool = False


class TicketUpdateRequest(BaseModel):
    status: Optional[TicketStatus] = None
    priority: Optional[TicketPriority] = None
    category: Optional[str] = Field(default=None, max_length=120)
    assigned_to: Optional[str] = Field(default=None, max_length=255)


class TicketEscalateRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=1000)


class TicketCreateRequest(BaseModel):
    customer_name: str = Field(..., min_length=1, max_length=120)
    customer_email: EmailStr
    subject: str = Field(..., min_length=2, max_length=240)
    message: str = Field(..., min_length=2, max_length=8000)
    category: str = Field(default="General", max_length=120)
    priority: TicketPriority = "medium"
    run_ai: bool = True


class TicketListResponse(BaseModel):
    items: list[TicketSummaryOut]
    total: int
    counts_by_status: dict[str, int]
