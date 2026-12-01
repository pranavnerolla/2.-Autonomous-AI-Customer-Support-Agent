from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field

from app.schemas.ticket import MessageOut, TicketStatus


class PublicWorkspaceInfo(BaseModel):
    id: UUID
    name: str
    slug: str
    company_description: str
    welcome_message: str
    categories: list[str]


class PublicChatStartRequest(BaseModel):
    customer_name: str = Field(..., min_length=1, max_length=120)
    customer_email: EmailStr
    subject: Optional[str] = Field(default=None, max_length=240)
    message: str = Field(..., min_length=2, max_length=4000)
    category: str = Field(default="General", max_length=120)


class PublicChatReplyRequest(BaseModel):
    customer_email: EmailStr
    message: str = Field(..., min_length=1, max_length=4000)


class PublicEscalateRequest(BaseModel):
    customer_email: EmailStr
    reason: str = Field(default="Customer requested human support agent.", max_length=500)


class PublicChatThreadResponse(BaseModel):
    ticket_id: UUID
    ticket_number: int
    subject: str
    status: TicketStatus
    requires_human: bool
    escalation_reason: Optional[str] = None
    messages: list[MessageOut]
