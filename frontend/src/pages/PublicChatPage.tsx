import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { RefreshCw, Send, ShieldAlert, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { StatusBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { ErrorBanner, LoadingSpinner } from "../components/ui/Feedback";
import { ConversationThread } from "../components/tickets/ConversationThread";
import type { PublicChatThread, PublicWorkspaceInfo } from "../types";

export function PublicChatPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const storageKey = `resolveai_chat_${slug}`;

  const [workspace, setWorkspace] = useState<PublicWorkspaceInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [thread, setThread] = useState<PublicChatThread | null>(null);
  const [customerEmail, setCustomerEmail] = useState("");

  const [startForm, setStartForm] = useState({
    customer_name: "",
    customer_email: "",
    category: "General",
    subject: "",
    message: "",
  });
  const [replyMessage, setReplyMessage] = useState("");
  const [sending, setSending] = useState(false);

  const refreshThread = useCallback(
    async (ticketId: string, email: string) => {
      try {
        const updated = await api.getPublicThread(slug, ticketId, email);
        setThread(updated);
      } catch {
        // Ignore transient polling failures
      }
    },
    [slug]
  );

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setError(null);
      try {
        const info = await api.getPublicWorkspace(slug);
        if (!active) return;
        setWorkspace(info);
        setStartForm((f) => ({ ...f, category: info.categories[0] || "General" }));

        const saved = sessionStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved) as { ticketId: string; email: string };
          if (parsed.ticketId && parsed.email) {
            setCustomerEmail(parsed.email);
            const existingThread = await api.getPublicThread(slug, parsed.ticketId, parsed.email);
            if (active) setThread(existingThread);
          }
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Support portal unavailable.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [slug, storageKey]);

  // Poll for human agent replies when conversation is escalated / in_progress
  useEffect(() => {
    if (!thread || !customerEmail) return;
    if (!thread.requires_human && thread.status !== "in_progress") return;
    const timer = window.setInterval(() => {
      void refreshThread(thread.ticket_id, customerEmail);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [thread, customerEmail, refreshThread]);

  async function handleStartChat(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const created = await api.startPublicChat(slug, {
        customer_name: startForm.customer_name,
        customer_email: startForm.customer_email,
        subject: startForm.subject || undefined,
        category: startForm.category,
        message: startForm.message,
      });
      setThread(created);
      setCustomerEmail(startForm.customer_email);
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ ticketId: created.ticket_id, email: startForm.customer_email })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit your question.");
    } finally {
      setSending(false);
    }
  }

  async function handleSendFollowup(e: React.FormEvent) {
    e.preventDefault();
    if (!thread || !replyMessage.trim()) return;
    setSending(true);
    setError(null);
    try {
      const updated = await api.sendPublicReply(slug, thread.ticket_id, {
        customer_email: customerEmail,
        message: replyMessage.trim(),
      });
      setThread(updated);
      setReplyMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  }

  async function handleRequestHuman() {
    if (!thread) return;
    setSending(true);
    setError(null);
    try {
      const updated = await api.requestPublicEscalation(slug, thread.ticket_id, {
        customer_email: customerEmail,
        reason: "Customer requested direct assistance from a human support specialist.",
      });
      setThread(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not escalate request.");
    } finally {
      setSending(false);
    }
  }

  function handleStartNewConversation() {
    sessionStorage.removeItem(storageKey);
    setThread(null);
    setStartForm((f) => ({ ...f, subject: "", message: "" }));
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="mx-auto max-w-3xl">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between rounded-2xl bg-[#0B1220] px-6 py-5 text-white shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold">{workspace?.name ?? "Customer Support"}</h1>
              <p className="text-xs text-slate-300">
                {workspace?.company_description || "AI-assisted support backed by verified documentation"}
              </p>
            </div>
          </div>
          {thread && (
            <button
              onClick={handleStartNewConversation}
              className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
            >
              New Request
            </button>
          )}
        </div>

        {loading ? (
          <LoadingSpinner label="Connecting to support portal..." />
        ) : error && !workspace ? (
          <ErrorBanner message={error} />
        ) : workspace ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            {error && (
              <div className="p-4 border-b border-slate-100">
                <ErrorBanner message={error} />
              </div>
            )}

            {!thread ? (
              <div className="p-6 sm:p-8">
                <div className="mb-6 rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 text-sm text-indigo-950">
                  {workspace.welcome_message}
                </div>

                <form onSubmit={handleStartChat} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Your Name</label>
                      <input
                        type="text"
                        required
                        value={startForm.customer_name}
                        onChange={(e) => setStartForm({ ...startForm, customer_name: e.target.value })}
                        placeholder="Jane Doe"
                        className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                      <input
                        type="email"
                        required
                        value={startForm.customer_email}
                        onChange={(e) => setStartForm({ ...startForm, customer_email: e.target.value })}
                        placeholder="jane@company.com"
                        className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Topic / Category</label>
                      <select
                        value={startForm.category}
                        onChange={(e) => setStartForm({ ...startForm, category: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                      >
                        {workspace.categories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Subject (optional)
                      </label>
                      <input
                        type="text"
                        value={startForm.subject}
                        onChange={(e) => setStartForm({ ...startForm, subject: e.target.value })}
                        placeholder="Brief summary of your question"
                        className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">How can we help?</label>
                    <textarea
                      rows={4}
                      required
                      value={startForm.message}
                      onChange={(e) => setStartForm({ ...startForm, message: e.target.value })}
                      placeholder="Ask your question..."
                      className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <Button type="submit" loading={sending} className="w-full sm:w-auto">
                    <Send className="h-4 w-4" />
                    Ask Support Assistant
                  </Button>
                </form>
              </div>
            ) : (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-6 py-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-400">Ticket #{thread.ticket_number}</span>
                      <StatusBadge status={thread.status} />
                    </div>
                    <h2 className="mt-1 text-sm font-semibold text-slate-900">{thread.subject}</h2>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void refreshThread(thread.ticket_id, customerEmail)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh
                    </Button>
                    {!thread.requires_human && thread.status !== "closed" && (
                      <Button size="sm" variant="outline" loading={sending} onClick={() => void handleRequestHuman()}>
                        <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                        Talk to a Human
                      </Button>
                    )}
                  </div>
                </div>

                {thread.requires_human && (
                  <div className="border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-xs text-amber-900">
                    <span className="font-semibold">Human Support Escalation Active:</span>{" "}
                    {thread.escalation_reason || "A human specialist has been notified and will reply in this thread."}
                  </div>
                )}

                <div className="max-h-[460px] overflow-y-auto bg-slate-50/40 p-6">
                  <ConversationThread messages={thread.messages} />
                </div>

                <form onSubmit={handleSendFollowup} className="border-t border-slate-200 bg-white p-4 flex gap-2.5">
                  <input
                    type="text"
                    value={replyMessage}
                    onChange={(e) => setReplyMessage(e.target.value)}
                    placeholder="Send a follow-up message..."
                    className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <Button type="submit" loading={sending} disabled={!replyMessage.trim()}>
                    <Send className="h-4 w-4" />
                    Send
                  </Button>
                </form>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
