from datetime import datetime
from typing import Literal, Optional
from uuid import UUID
from pydantic import BaseModel, Field


AIProviderType = Literal["openai", "gemini", "openai_compatible"]


class WorkspaceProfileUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    slug: str = Field(..., min_length=2, max_length=80, pattern=r"^[a-z0-9-]+$")
    support_email: str = Field(default="", max_length=255)
    company_description: str = Field(default="", max_length=2000)
    welcome_message: str = Field(default="", max_length=500)


class AIConfigUpdate(BaseModel):
    ai_provider: AIProviderType
    ai_model: str = Field(..., min_length=1, max_length=120)
    embedding_model: str = Field(..., min_length=1, max_length=120)
    system_prompt: str = Field(..., min_length=10, max_length=4000)
    temperature: float = Field(..., ge=0.0, le=1.0)
    confidence_threshold: float = Field(..., ge=0.0, le=1.0)
    top_k: int = Field(..., ge=1, le=20)
    auto_escalate_low_confidence: bool


class HandoffPreferencesUpdate(BaseModel):
    escalation_keywords: list[str]
    handoff_message: str = Field(..., min_length=5, max_length=1000)
    escalation_sla_minutes: int = Field(..., ge=1, le=1440)
    default_assignee_email: str = Field(default="", max_length=255)


class WorkspaceSettingsOut(BaseModel):
    workspace_id: UUID
    ai_provider: AIProviderType
    ai_model: str
    embedding_model: str
    system_prompt: str
    temperature: float
    confidence_threshold: float
    top_k: int
    auto_escalate_low_confidence: bool
    escalation_keywords: list[str]
    handoff_message: str
    escalation_sla_minutes: int
    default_assignee_email: str
    updated_at: datetime


class SupportCategoryCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    description: str = Field(default="", max_length=300)
    default_priority: Literal["low", "medium", "high", "urgent"] = "medium"
    is_active: bool = True


class SupportCategoryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    description: Optional[str] = Field(default=None, max_length=300)
    default_priority: Optional[Literal["low", "medium", "high", "urgent"]] = None
    is_active: Optional[bool] = None


class SupportCategoryOut(BaseModel):
    id: UUID
    workspace_id: UUID
    name: str
    description: str
    default_priority: Literal["low", "medium", "high", "urgent"]
    is_active: bool
    created_at: datetime


class FullSettingsResponse(BaseModel):
    workspace: dict
    settings: WorkspaceSettingsOut
    categories: list[SupportCategoryOut]
    available_ai_providers: list[str]
    provider_status: dict[str, bool]
