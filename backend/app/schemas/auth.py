from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel


class WorkspaceOut(BaseModel):
    id: UUID
    owner_user_id: UUID
    name: str
    slug: str
    support_email: str
    company_description: str
    welcome_message: str
    created_at: datetime
    updated_at: datetime


class UserWorkspaceResponse(BaseModel):
    user_id: UUID
    email: str
    full_name: Optional[str] = None
    workspace: WorkspaceOut
    ai_configured: bool
    available_ai_providers: list[str]
