from datetime import date, datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel


class TrendPoint(BaseModel):
    date: date
    total: int
    ai_resolved: int
    escalated: int
    human_handled: int


class CategoryBreakdown(BaseModel):
    category: str
    count: int
    resolved_count: int
    escalated_count: int
    avg_response_seconds: Optional[float] = None


class DashboardStatsResponse(BaseModel):
    total_tickets: int
    open_tickets: int
    escalated_tickets: int
    resolved_tickets: int
    avg_response_seconds: Optional[float] = None
    ai_resolution_rate: Optional[float] = None
    indexed_documents: int
    failed_documents: int
    trend: list[TrendPoint]
    recent_tickets: list[dict]


class AnalyticsResponse(BaseModel):
    days: int
    total_tickets: int
    resolved_tickets: int
    resolution_rate: Optional[float] = None
    ai_handled_count: int
    human_handled_count: int
    unassigned_count: int
    escalated_count: int
    avg_first_response_seconds: Optional[float] = None
    avg_resolution_seconds: Optional[float] = None
    volume_over_time: list[TrendPoint]
    common_issues: list[CategoryBreakdown]
