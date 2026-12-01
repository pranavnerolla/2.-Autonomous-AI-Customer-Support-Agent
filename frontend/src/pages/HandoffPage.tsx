import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, ShieldAlert, UserCheck } from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card } from "../components/ui/Card";
import { Badge, PriorityBadge, StatusBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { EmptyState, ErrorBanner, LoadingSpinner, SuccessBanner } from "../components/ui/Feedback";
import { api } from "../lib/api";
import { formatRelativeTime } from "../lib/format";
import type { TicketSummary } from "../types";

export function HandoffPage() {
  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getTickets({ requires_human: true });
      setTickets(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load human handoff queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function handleTakeover(ticketId: string) {
    setBusyId(ticketId);
    setActionMsg(null);
    try {
      await api.takeoverTicket(ticketId);
      setActionMsg("You took over the ticket. Open it in the Inbox to reply.");
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to take over ticket.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppLayout
      title="Human Handoff Queue"
      subtitle="Escalated conversations requiring human verification or specialist review"
      actions={
        <Button variant="outline" size="sm" onClick={() => void loadQueue()}>
          Refresh Queue
        </Button>
      }
    >
      <div className="space-y-4">
        {actionMsg && <SuccessBanner message={actionMsg} />}
        {error && <ErrorBanner message={error} onRetry={() => void loadQueue()} />}

        {loading ? (
          <LoadingSpinner label="Loading escalated tickets..." />
        ) : tickets.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />}
            title="Human handoff queue is clear"
            description="No escalated tickets currently require human intervention. Any low-confidence or keyword-matched queries will appear here automatically."
          />
        ) : (
          <div className="grid gap-4">
            {tickets.map((t) => (
              <Card key={t.id} className="p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-400">#{t.ticket_number}</span>
                      <StatusBadge status={t.status} />
                      <PriorityBadge priority={t.priority} />
                      {t.is_demo && <Badge tone="amber">DEMO</Badge>}
                      <span className="text-xs text-slate-400">• {formatRelativeTime(t.updated_at)}</span>
                    </div>

                    <h3 className="text-base font-semibold text-slate-900">{t.subject}</h3>

                    <p className="text-xs text-slate-500">
                      Customer: <span className="font-medium text-slate-800">{t.customer_name}</span> ({t.customer_email}) • Category:{" "}
                      <span className="font-medium text-slate-700">{t.category}</span>
                      {t.assigned_to && (
                        <>
                          {" "}• Assigned to <span className="font-medium text-indigo-700">{t.assigned_to}</span>
                        </>
                      )}
                    </p>

                    <div className="rounded-lg border border-rose-200/80 bg-rose-50/80 px-3.5 py-2.5 text-xs text-rose-800">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                        Escalation Reason:
                      </span>{" "}
                      {t.escalation_reason || "Flagged for human support review."}
                      {t.ai_confidence !== null && t.ai_confidence !== undefined && (
                        <span className="ml-2 text-rose-600">
                          (AI confidence: {(t.ai_confidence * 100).toFixed(0)}%)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      loading={busyId === t.id}
                      onClick={() => void handleTakeover(t.id)}
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Take Over
                    </Button>
                    <Link
                      to={`/inbox?ticket=${t.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Open Conversation
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
