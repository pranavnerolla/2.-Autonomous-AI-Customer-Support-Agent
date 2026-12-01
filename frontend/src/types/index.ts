export type TicketStatus = "open" | "in_progress" | "escalated" | "resolved" | "closed";
export type TicketPriority = "low" | "medium" | "high" | "urgent";
export type HandledBy = "ai" | "human" | "unassigned";
export type SenderType = "customer" | "ai" | "agent" | "system";
export type DocumentStatus = "pending" | "processing" | "indexed" | "failed";
export type AIProviderType = "openai" | "gemini" | "openai_compatible";

export interface Workspace {
  id: string;
  owner_user_id: string;
  name: string;
  slug: string;
  support_email: string;
  company_description: string;
  welcome_message: string;
  created_at: string;
  updated_at: string;
}

export interface UserWorkspaceResponse {
  user_id: string;
  email: string;
  full_name: string | null;
  workspace: Workspace;
  ai_configured: boolean;
  available_ai_providers: string[];
}

export interface SourceReference {
  chunk_id: string;
  document_id: string;
  document_title: string;
  filename: string;
  excerpt: string;
  similarity: number;
}

export interface Message {
  id: string;
  ticket_id: string;
  sender_type: SenderType;
  sender_name: string;
  content: string;
  sources: SourceReference[];
  confidence: number | null;
  is_grounded: boolean | null;
  created_at: string;
}

export interface TicketAssignment {
  id: string;
  ticket_id: string;
  assigned_to: string;
  assigned_by: string;
  notes: string;
  created_at: string;
}

export interface TicketEscalation {
  id: string;
  ticket_id: string;
  reason: string;
  triggered_by: string;
  ai_confidence: number | null;
  status: "open" | "acknowledged" | "resolved";
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface CustomerRecord {
  id: string;
  workspace_id: string;
  name: string;
  email: string;
  company: string;
  notes: string;
  is_demo: boolean;
  ticket_count: number;
  open_ticket_count: number;
  last_ticket_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TicketSummary {
  id: string;
  ticket_number: number;
  customer_id?: string | null;
  customer_name: string;
  customer_email: string;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: string;
  handled_by: HandledBy;
  requires_human: boolean;
  escalation_reason: string | null;
  escalated_at: string | null;
  assigned_to: string | null;
  ai_confidence: number | null;
  first_response_at: string | null;
  resolved_at: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  last_message_preview?: string | null;
}

export interface TicketDetail extends TicketSummary {
  messages: Message[];
  assignments?: TicketAssignment[];
  escalations?: TicketEscalation[];
}

export interface TicketListResponse {
  items: TicketSummary[];
  total: number;
  counts_by_status: Record<string, number>;
}

export interface KnowledgeDocument {
  id: string;
  workspace_id: string;
  title: string;
  filename: string;
  file_type: "pdf" | "txt" | "md";
  file_size: number;
  status: DocumentStatus;
  error_message: string | null;
  chunk_count: number;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  indexed_at: string | null;
}

export interface RetrievedChunk {
  chunk_id: string;
  document_id: string;
  document_title: string;
  filename: string;
  chunk_index: number;
  content: string;
  metadata: Record<string, unknown>;
  similarity: number;
}

export interface TrendPoint {
  date: string;
  total: number;
  ai_resolved: number;
  escalated: number;
  human_handled: number;
}

export interface DashboardStats {
  total_tickets: number;
  open_tickets: number;
  escalated_tickets: number;
  resolved_tickets: number;
  avg_response_seconds: number | null;
  ai_resolution_rate: number | null;
  indexed_documents: number;
  failed_documents: number;
  trend: TrendPoint[];
  recent_tickets: TicketSummary[];
}

export interface CategoryBreakdown {
  category: string;
  count: number;
  resolved_count: number;
  escalated_count: number;
  avg_response_seconds: number | null;
}

export interface AnalyticsReport {
  days: number;
  total_tickets: number;
  resolved_tickets: number;
  resolution_rate: number | null;
  ai_handled_count: number;
  human_handled_count: number;
  unassigned_count: number;
  escalated_count: number;
  avg_first_response_seconds: number | null;
  avg_resolution_seconds: number | null;
  volume_over_time: TrendPoint[];
  common_issues: CategoryBreakdown[];
}

export interface WorkspaceSettings {
  workspace_id: string;
  ai_provider: AIProviderType;
  ai_model: string;
  embedding_model: string;
  system_prompt: string;
  temperature: number;
  confidence_threshold: number;
  top_k: number;
  auto_escalate_low_confidence: boolean;
  escalation_keywords: string[];
  handoff_message: string;
  escalation_sla_minutes: number;
  default_assignee_email: string;
  updated_at: string;
}

export interface SupportCategory {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  default_priority: TicketPriority;
  is_active: boolean;
  created_at: string;
}

export interface FullSettingsResponse {
  workspace: Workspace;
  settings: WorkspaceSettings;
  categories: SupportCategory[];
  available_ai_providers: string[];
  provider_status: Record<string, boolean>;
}

export interface PublicWorkspaceInfo {
  id: string;
  name: string;
  slug: string;
  company_description: string;
  welcome_message: string;
  categories: string[];
}

export interface PublicChatThread {
  ticket_id: string;
  ticket_number: number;
  subject: string;
  status: TicketStatus;
  requires_human: boolean;
  escalation_reason: string | null;
  messages: Message[];
}
