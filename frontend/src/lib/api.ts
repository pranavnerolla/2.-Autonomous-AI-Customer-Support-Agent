import { supabase } from "./supabase";
import type {
  AnalyticsReport,
  CustomerRecord,
  DashboardStats,
  FullSettingsResponse,
  KnowledgeDocument,
  PublicChatThread,
  PublicWorkspaceInfo,
  RetrievedChunk,
  SupportCategory,
  TicketDetail,
  TicketListResponse,
  TicketPriority,
  TicketStatus,
  UserWorkspaceResponse,
  Workspace,
  WorkspaceSettings,
} from "../types";

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").trim().replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function getAccessToken(): Promise<string> {
  if (!supabase) {
    throw new ApiError("Supabase authentication is not configured.", 503, "AUTH_NOT_CONFIGURED");
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new ApiError("Your session has expired. Please sign in again.", 401, "UNAUTHORIZED");
  }
  return token;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  authenticated = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (authenticated) {
    const token = await getAccessToken();
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }

  let resp: Response;
  try {
    resp = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      `Cannot reach backend API${API_BASE ? ` at ${API_BASE}` : ""}. Make sure the FastAPI server is running.`,
      0,
      "NETWORK_ERROR"
    );
  }

  if (!resp.ok) {
    let message = `Request failed (${resp.status})`;
    let code: string | undefined;
    try {
      const payload = await resp.json();
      if (payload?.detail?.message) {
        message = payload.detail.message;
        code = payload.detail.code;
      } else if (typeof payload?.detail === "string") {
        message = payload.detail;
      } else if (Array.isArray(payload?.detail)) {
        message = payload.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join("; ");
      }
    } catch {
      // ignore non-json error bodies
    }
    throw new ApiError(message, resp.status, code);
  }

  return (await resp.json()) as T;
}

export const api = {
  getWorkspaceMe: () => request<UserWorkspaceResponse>("/api/workspace/me"),

  seedDemoData: () =>
    request<{ seeded: boolean; message?: string; tickets_created?: number }>("/api/workspace/demo-seed", {
      method: "POST",
    }),

  clearDemoData: () =>
    request<{ deleted_tickets: number; deleted_documents: number }>("/api/workspace/demo-seed", {
      method: "DELETE",
    }),

  getDashboard: () => request<DashboardStats>("/api/dashboard"),

  getTickets: (params: {
    status?: string;
    priority?: string;
    category?: string;
    search?: string;
    requires_human?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.priority && params.priority !== "all") qs.set("priority", params.priority);
    if (params.category && params.category !== "all") qs.set("category", params.category);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.requires_human !== undefined) qs.set("requires_human", String(params.requires_human));
    const query = qs.toString();
    return request<TicketListResponse>(`/api/tickets${query ? `?${query}` : ""}`);
  },

  getTicketDetail: (ticketId: string) => request<TicketDetail>(`/api/tickets/${ticketId}`),

  createTicket: (payload: {
    customer_name: string;
    customer_email: string;
    subject: string;
    message: string;
    category: string;
    priority: TicketPriority;
    run_ai: boolean;
  }) =>
    request<TicketDetail>("/api/tickets", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateTicket: (
    ticketId: string,
    payload: {
      status?: TicketStatus;
      priority?: TicketPriority;
      category?: string;
      assigned_to?: string;
    }
  ) =>
    request<TicketDetail>(`/api/tickets/${ticketId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  replyToTicket: (ticketId: string, payload: { content: string; resolve_ticket?: boolean }) =>
    request<TicketDetail>(`/api/tickets/${ticketId}/reply`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  takeoverTicket: (ticketId: string) =>
    request<TicketDetail>(`/api/tickets/${ticketId}/takeover`, {
      method: "POST",
    }),

  escalateTicket: (ticketId: string, reason: string) =>
    request<TicketDetail>(`/api/tickets/${ticketId}/escalate`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  getCustomers: (search?: string) =>
    request<CustomerRecord[]>(
      `/api/customers${search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : ""}`
    ),

  getCustomerDetail: (customerId: string) =>
    request<CustomerRecord & { tickets: Array<Record<string, unknown>> }>(`/api/customers/${customerId}`),

  updateCustomer: (customerId: string, payload: { name?: string; company?: string; notes?: string }) =>
    request<CustomerRecord>(`/api/customers/${customerId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getDocuments: () => request<KnowledgeDocument[]>("/api/knowledge/documents"),

  uploadDocument: (file: File, title?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (title?.trim()) form.append("title", title.trim());
    return request<KnowledgeDocument>("/api/knowledge/documents", {
      method: "POST",
      body: form,
    });
  },

  reindexDocument: (docId: string) =>
    request<KnowledgeDocument>(`/api/knowledge/documents/${docId}/reindex`, {
      method: "POST",
    }),

  reindexAllDocuments: () =>
    request<KnowledgeDocument[]>("/api/knowledge/reindex-all", {
      method: "POST",
    }),

  deleteDocument: (docId: string) =>
    request<{ deleted: boolean; id: string }>(`/api/knowledge/documents/${docId}`, {
      method: "DELETE",
    }),

  testRetrieval: (query: string, top_k = 5) =>
    request<{ query: string; chunks: RetrievedChunk[] }>("/api/knowledge/retrieve", {
      method: "POST",
      body: JSON.stringify({ query, top_k }),
    }),

  getAnalytics: (days: number) => request<AnalyticsReport>(`/api/analytics?days=${days}`),

  getSettings: () => request<FullSettingsResponse>("/api/settings"),

  updateProfile: (payload: {
    name: string;
    slug: string;
    support_email: string;
    company_description: string;
    welcome_message: string;
  }) =>
    request<Workspace>("/api/settings/profile", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  updateAIConfig: (payload: {
    ai_provider: string;
    ai_model: string;
    embedding_model: string;
    system_prompt: string;
    temperature: number;
    confidence_threshold: number;
    top_k: number;
    auto_escalate_low_confidence: boolean;
  }) =>
    request<WorkspaceSettings>("/api/settings/ai", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  updateHandoff: (payload: {
    escalation_keywords: string[];
    handoff_message: string;
    escalation_sla_minutes: number;
    default_assignee_email: string;
  }) =>
    request<WorkspaceSettings>("/api/settings/handoff", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  createCategory: (payload: {
    name: string;
    description: string;
    default_priority: TicketPriority;
  }) =>
    request<SupportCategory>("/api/settings/categories", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateCategory: (
    categoryId: string,
    payload: Partial<{ name: string; description: string; default_priority: TicketPriority; is_active: boolean }>
  ) =>
    request<SupportCategory>(`/api/settings/categories/${categoryId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteCategory: (categoryId: string) =>
    request<{ deleted: boolean }>(`/api/settings/categories/${categoryId}`, {
      method: "DELETE",
    }),

  // Public customer-facing chat endpoints (no Supabase Auth token required)
  getPublicWorkspace: (slug: string) =>
    request<PublicWorkspaceInfo>(`/api/public/chat/${encodeURIComponent(slug)}`, {}, false),

  startPublicChat: (
    slug: string,
    payload: {
      customer_name: string;
      customer_email: string;
      subject?: string;
      message: string;
      category: string;
    }
  ) =>
    request<PublicChatThread>(
      `/api/public/chat/${encodeURIComponent(slug)}/tickets`,
      { method: "POST", body: JSON.stringify(payload) },
      false
    ),

  getPublicThread: (slug: string, ticketId: string, email: string) =>
    request<PublicChatThread>(
      `/api/public/chat/${encodeURIComponent(slug)}/tickets/${ticketId}?email=${encodeURIComponent(email)}`,
      {},
      false
    ),

  sendPublicReply: (slug: string, ticketId: string, payload: { customer_email: string; message: string }) =>
    request<PublicChatThread>(
      `/api/public/chat/${encodeURIComponent(slug)}/tickets/${ticketId}/messages`,
      { method: "POST", body: JSON.stringify(payload) },
      false
    ),

  requestPublicEscalation: (slug: string, ticketId: string, payload: { customer_email: string; reason: string }) =>
    request<PublicChatThread>(
      `/api/public/chat/${encodeURIComponent(slug)}/tickets/${ticketId}/escalate`,
      { method: "POST", body: JSON.stringify(payload) },
      false
    ),
};
