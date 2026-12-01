import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  Inbox,
  MessageSquare,
  Sparkles,
  Ticket,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card, CardHeader } from "../components/ui/Card";
import { StatCard } from "../components/ui/StatCard";
import { Badge, PriorityBadge, StatusBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { EmptyState, ErrorBanner, LoadingSpinner } from "../components/ui/Feedback";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import { formatDurationSeconds, formatRelativeTime, formatShortDate } from "../lib/format";
import type { DashboardStats } from "../types";

export function DashboardPage() {
  const { workspaceInfo } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getDashboard();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard metrics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleSeedDemo() {
    setSeeding(true);
    try {
      await api.seedDemoData();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load demo data.");
    } finally {
      setSeeding(false);
    }
  }

  const slug = workspaceInfo?.workspace.slug;

  return (
    <AppLayout
      title="Support Overview"
      subtitle="Live metrics calculated directly from your workspace database"
      actions={
        slug && (
          <a
            href={`/chat/${slug}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shadow-xs"
          >
            Customer Chat Portal
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
          </a>
        )
      }
    >
      {loading ? (
        <LoadingSpinner label="Loading workspace metrics..." />
      ) : error ? (
        <ErrorBanner message={error} onRetry={() => void loadDashboard()} />
      ) : stats ? (
        <div className="space-y-6">
          {/* KPI Grid */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard
              label="Total Tickets"
              value={stats.total_tickets}
              subtext={`${stats.indexed_documents} indexed KB docs`}
              icon={<Ticket className="h-4 w-4" />}
              accent="blue"
            />
            <StatCard
              label="Open Queue"
              value={stats.open_tickets}
              subtext={`${stats.escalated_tickets} awaiting human handoff`}
              icon={<Inbox className="h-4 w-4" />}
              accent="amber"
            />
            <StatCard
              label="Resolved Tickets"
              value={stats.resolved_tickets}
              subtext="Resolved or closed"
              icon={<CheckCircle2 className="h-4 w-4" />}
              accent="emerald"
            />
            <StatCard
              label="Avg First Response"
              value={formatDurationSeconds(stats.avg_response_seconds)}
              subtext="From ticket creation"
              icon={<Clock className="h-4 w-4" />}
              accent="indigo"
            />
            <StatCard
              label="AI Resolution Rate"
              value={stats.ai_resolution_rate !== null ? `${stats.ai_resolution_rate}%` : "—"}
              subtext="AI-resolved / total tickets"
              icon={<Bot className="h-4 w-4" />}
              accent="indigo"
            />
          </div>

          {stats.total_tickets === 0 && (
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" />}
              title="No support tickets recorded yet"
              description="Upload documentation in Knowledge Base and share your Customer Chat Portal link to start receiving real AI-resolved tickets — or load clearly labeled sample demo records to explore the platform."
              action={
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <Link
                    to="/knowledge"
                    className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                  >
                    Upload Knowledge Base
                  </Link>
                  <Button variant="outline" size="sm" loading={seeding} onClick={() => void handleSeedDemo()}>
                    <Sparkles className="h-3.5 w-3.5" />
                    Load Sample Demo Data
                  </Button>
                </div>
              }
            />
          )}

          {/* Trend Chart + Recent Conversations */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader
                title="14-Day Ticket Volume"
                subtitle="Daily incoming tickets, AI resolutions, and human escalations"
              />
              <div className="p-5">
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={stats.trend.map((pt) => ({ ...pt, label: formatShortDate(pt.date) }))}
                      margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#2563EB" stopOpacity={0.18} />
                          <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="colorAi" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6366F1" stopOpacity={0.22} />
                          <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: 10,
                          borderColor: "#E2E8F0",
                          fontSize: 12,
                          boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="total"
                        name="Total Tickets"
                        stroke="#2563EB"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#colorTotal)"
                      />
                      <Area
                        type="monotone"
                        dataKey="ai_resolved"
                        name="AI Resolved"
                        stroke="#6366F1"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#colorAi)"
                      />
                      <Area
                        type="monotone"
                        dataKey="escalated"
                        name="Escalated"
                        stroke="#E11D48"
                        strokeWidth={1.75}
                        fillOpacity={0}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader
                title="Recent Conversations"
                subtitle="Latest customer threads"
                action={
                  <Link to="/inbox" className="text-xs font-medium text-indigo-600 hover:text-indigo-700">
                    Open Inbox
                  </Link>
                }
              />
              <div className="divide-y divide-slate-100">
                {stats.recent_tickets.length === 0 ? (
                  <p className="px-5 py-10 text-center text-xs text-slate-400">
                    No conversations yet.
                  </p>
                ) : (
                  stats.recent_tickets.map((t) => (
                    <Link
                      key={t.id}
                      to={`/inbox?ticket=${t.id}`}
                      className="block px-5 py-3.5 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium text-slate-400">#{t.ticket_number}</span>
                            {t.is_demo && <Badge tone="amber">DEMO</Badge>}
                            <p className="truncate text-sm font-medium text-slate-900">{t.subject}</p>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {t.customer_name} • {t.category}
                          </p>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-400">
                          {formatRelativeTime(t.updated_at)}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <StatusBadge status={t.status} />
                        <PriorityBadge priority={t.priority} />
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      ) : null}
    </AppLayout>
  );
}
