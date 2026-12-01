import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Inbox as InboxIcon,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { Badge, PriorityBadge, StatusBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { EmptyState, ErrorBanner, LoadingSpinner } from "../components/ui/Feedback";
import { Modal } from "../components/ui/Modal";
import { ConversationThread } from "../components/tickets/ConversationThread";
import { CustomerDetailsPanel } from "../components/tickets/CustomerDetailsPanel";
import { api } from "../lib/api";
import { formatRelativeTime } from "../lib/format";
import type { TicketDetail, TicketPriority, TicketStatus, TicketSummary } from "../types";

export function InboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("ticket");

  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [showNewModal, setShowNewModal] = useState(false);
  const [newForm, setNewForm] = useState({
    customer_name: "",
    customer_email: "",
    subject: "",
    category: "General",
    priority: "medium" as TicketPriority,
    message: "",
    run_ai: true,
  });

  const loadTickets = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const res = await api.getTickets({
        status: statusFilter,
        priority: priorityFilter,
        category: categoryFilter,
        search: searchQuery,
      });
      setTickets(res.items);
      if (!selectedId && res.items.length > 0) {
        setSearchParams({ ticket: res.items[0].id }, { replace: true });
      }
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to load tickets.");
    } finally {
      setListLoading(false);
    }
  }, [statusFilter, priorityFilter, categoryFilter, searchQuery, selectedId, setSearchParams]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => setCategories(s.categories.map((c) => c.name)))
      .catch(() => {});
  }, []);

  const loadDetail = useCallback(async (ticketId: string) => {
    setDetailLoading(true);
    try {
      const d = await api.getTicketDetail(ticketId);
      setDetail(d);
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to load conversation.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  async function handleSendReply(resolveTicket = false) {
    if (!detail || !replyText.trim()) return;
    setActionBusy(true);
    try {
      const updated = await api.replyToTicket(detail.id, {
        content: replyText.trim(),
        resolve_ticket: resolveTicket,
      });
      setDetail(updated);
      setReplyText("");
      await loadTickets();
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to send reply.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleUpdateTicket(patch: {
    status?: TicketStatus;
    priority?: TicketPriority;
    assigned_to?: string;
  }) {
    if (!detail) return;
    setActionBusy(true);
    try {
      const updated = await api.updateTicket(detail.id, patch);
      setDetail(updated);
      await loadTickets();
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to update ticket.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleTakeover() {
    if (!detail) return;
    setActionBusy(true);
    try {
      const updated = await api.takeoverTicket(detail.id);
      setDetail(updated);
      await loadTickets();
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to take over ticket.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleEscalate() {
    if (!detail) return;
    const reason = window.prompt("Enter escalation reason for human handoff:", "Needs specialist verification");
    if (!reason?.trim()) return;
    setActionBusy(true);
    try {
      const updated = await api.escalateTicket(detail.id, reason.trim());
      setDetail(updated);
      await loadTickets();
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to escalate ticket.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    setActionBusy(true);
    try {
      const created = await api.createTicket(newForm);
      setShowNewModal(false);
      setNewForm({
        customer_name: "",
        customer_email: "",
        subject: "",
        category: categories[0] || "General",
        priority: "medium",
        message: "",
        run_ai: true,
      });
      setSearchParams({ ticket: created.id });
      setDetail(created);
      await loadTickets();
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to create ticket.");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <AppLayout
      title="AI Support Inbox"
      subtitle="Manage AI-resolved threads, human replies, and ticket lifecycle"
      actions={
        <Button size="sm" onClick={() => setShowNewModal(true)}>
          <Plus className="h-3.5 w-3.5" />
          New Ticket
        </Button>
      }
    >
      <div className="flex h-[calc(100vh-8.5rem)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subject, customer, email, or #ticket..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="escalated">Escalated</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {listError && (
          <div className="p-3">
            <ErrorBanner message={listError} onRetry={() => void loadTickets()} />
          </div>
        )}

        {/* 3-Pane Content */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
          {/* Left Ticket List */}
          <div className="overflow-y-auto border-b border-slate-200 lg:col-span-4 lg:border-b-0 lg:border-r">
            {listLoading ? (
              <LoadingSpinner label="Loading tickets..." />
            ) : tickets.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<InboxIcon className="h-5 w-5" />}
                  title="No matching tickets"
                  description="Try clearing your filters or create a test ticket."
                />
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {tickets.map((t) => {
                  const active = selectedId === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setSearchParams({ ticket: t.id })}
                      className={`w-full text-left px-4 py-3.5 transition-colors ${
                        active ? "bg-indigo-50/70 border-l-2 border-l-indigo-600" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-400">#{t.ticket_number}</span>
                        <span className="text-[11px] text-slate-400">{formatRelativeTime(t.updated_at)}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        {t.is_demo && <Badge tone="amber">DEMO</Badge>}
                        <p className="truncate text-sm font-medium text-slate-900">{t.subject}</p>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {t.customer_name} • {t.category}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={t.status} />
                        <PriorityBadge priority={t.priority} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Center Conversation Thread */}
          <div className="flex min-h-0 flex-col lg:col-span-5 lg:border-r lg:border-slate-200">
            {detailLoading ? (
              <LoadingSpinner label="Loading conversation..." />
            ) : !detail ? (
              <div className="flex flex-1 items-center justify-center p-6 text-xs text-slate-400">
                Select a ticket from the list to inspect its conversation.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-400">#{detail.ticket_number}</span>
                      <h2 className="truncate text-sm font-semibold text-slate-900">{detail.subject}</h2>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {detail.status !== "in_progress" && (
                      <Button size="sm" variant="outline" loading={actionBusy} onClick={() => void handleTakeover()}>
                        <UserCheck className="h-3.5 w-3.5" />
                        Assign to Me
                      </Button>
                    )}
                    {detail.status !== "escalated" && detail.status !== "closed" && (
                      <Button size="sm" variant="outline" loading={actionBusy} onClick={() => void handleEscalate()}>
                        <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                        Escalate
                      </Button>
                    )}
                    {detail.status === "resolved" || detail.status === "closed" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={actionBusy}
                        onClick={() => void handleUpdateTicket({ status: "open" })}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reopen
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={actionBusy}
                        onClick={() => void handleUpdateTicket({ status: "closed" })}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Close
                      </Button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto bg-slate-50/50 p-5">
                  <ConversationThread messages={detail.messages} />
                </div>

                <div className="border-t border-slate-200 bg-white p-4">
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a human agent reply to the customer..."
                    className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                  <div className="mt-2.5 flex items-center justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      loading={actionBusy}
                      disabled={!replyText.trim()}
                      onClick={() => void handleSendReply(false)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send Reply
                    </Button>
                    <Button
                      size="sm"
                      loading={actionBusy}
                      disabled={!replyText.trim()}
                      onClick={() => void handleSendReply(true)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Reply & Resolve
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Right Customer & Ticket Metadata */}
          <div className="hidden overflow-y-auto p-5 lg:col-span-3 lg:block">
            {detail ? (
              <CustomerDetailsPanel
                ticket={detail}
                updating={actionBusy}
                onUpdate={(patch) => void handleUpdateTicket(patch)}
              />
            ) : (
              <p className="text-xs text-slate-400">Customer details appear here.</p>
            )}
          </div>
        </div>
      </div>

      {/* Create Ticket / Test AI Modal */}
      <Modal open={showNewModal} title="Create Support Ticket (Run AI Agent)" onClose={() => setShowNewModal(false)}>
        <form onSubmit={handleCreateTicket} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer Name</label>
              <input
                type="text"
                required
                value={newForm.customer_name}
                onChange={(e) => setNewForm({ ...newForm, customer_name: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer Email</label>
              <input
                type="email"
                required
                value={newForm.customer_email}
                onChange={(e) => setNewForm({ ...newForm, customer_email: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
            <input
              type="text"
              required
              value={newForm.subject}
              onChange={(e) => setNewForm({ ...newForm, subject: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={newForm.category}
                onChange={(e) => setNewForm({ ...newForm, category: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm bg-white"
              >
                <option value="General">General</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={newForm.priority}
                onChange={(e) => setNewForm({ ...newForm, priority: e.target.value as TicketPriority })}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm bg-white"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Customer Question</label>
            <textarea
              rows={4}
              required
              value={newForm.message}
              onChange={(e) => setNewForm({ ...newForm, message: e.target.value })}
              placeholder="Ask a question grounded in your knowledge base..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={newForm.run_ai}
              onChange={(e) => setNewForm({ ...newForm, run_ai: e.target.checked })}
              className="rounded border-slate-300 text-indigo-600"
            />
            Run AI Customer Agent immediately (searches Knowledge Base & escalates if unverified)
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowNewModal(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={actionBusy}>
              Create Ticket
            </Button>
          </div>
        </form>
      </Modal>
    </AppLayout>
  );
}
