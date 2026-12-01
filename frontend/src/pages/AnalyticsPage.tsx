import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, Bot, CheckCircle2, Clock, Users } from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card, CardHeader } from "../components/ui/Card";
import { StatCard } from "../components/ui/StatCard";
import { EmptyState, ErrorBanner, LoadingSpinner } from "../components/ui/Feedback";
import { api } from "../lib/api";
import { formatDurationSeconds, formatShortDate } from "../lib/format";
import type { AnalyticsReport } from "../types";

export function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAnalytics(days);
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load analytics.");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handlingDistribution = report
    ? [
        { name: "AI Handled", value: report.ai_handled_count, color: "#6366F1" },
        { name: "Human Handled", value: report.human_handled_count, color: "#2563EB" },
        { name: "Unassigned", value: report.unassigned_count, color: "#94A3B8" },
      ].filter((d) => d.value > 0)
    : [];

  return (
    <AppLayout
      title="Analytics & Performance"
      subtitle="Aggregated ticket volume, resolution rates, and response-time SLAs"
      actions={
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-xs">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                days === d ? "bg-indigo-600 text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      }
    >
      {loading ? (
        <LoadingSpinner label="Running analytics queries..." />
      ) : error ? (
        <ErrorBanner message={error} onRetry={() => void loadAnalytics()} />
      ) : report ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={`Ticket Volume (${days}d)`}
              value={report.total_tickets}
              subtext={`${report.escalated_count} escalated to humans`}
              icon={<BarChart3 className="h-4 w-4" />}
              accent="blue"
            />
            <StatCard
              label="Overall Resolution Rate"
              value={report.resolution_rate !== null ? `${report.resolution_rate}%` : "—"}
              subtext={`${report.resolved_tickets} resolved or closed`}
              icon={<CheckCircle2 className="h-4 w-4" />}
              accent="emerald"
            />
            <StatCard
              label="Avg First Response"
              value={formatDurationSeconds(report.avg_first_response_seconds)}
              subtext="Initial AI or agent reply"
              icon={<Clock className="h-4 w-4" />}
              accent="indigo"
            />
            <StatCard
              label="Avg Time to Resolve"
              value={formatDurationSeconds(report.avg_resolution_seconds)}
              subtext="Creation to resolution"
              icon={<Users className="h-4 w-4" />}
              accent="amber"
            />
          </div>

          {report.total_tickets === 0 ? (
            <EmptyState
              icon={<BarChart3 className="h-5 w-5" />}
              title={`No tickets in the last ${days} days`}
              description="Analytics charts populate automatically as real or demo tickets are created in your workspace."
            />
          ) : (
            <>
              <div className="grid gap-6 lg:grid-cols-12">
                <Card className="lg:col-span-8">
                  <CardHeader
                    title="Ticket Volume Over Time"
                    subtitle="Daily AI-resolved vs human-handled vs escalated tickets"
                  />
                  <div className="p-5">
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={report.volume_over_time.map((p) => ({
                            ...p,
                            label: formatShortDate(p.date),
                          }))}
                          margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} tickLine={false} axisLine={false} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} tickLine={false} axisLine={false} />
                          <Tooltip
                            contentStyle={{
                              borderRadius: 10,
                              borderColor: "#E2E8F0",
                              fontSize: 12,
                            }}
                          />
                          <Bar dataKey="ai_resolved" name="AI Resolved" fill="#6366F1" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="human_handled" name="Human Handled" fill="#2563EB" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="escalated" name="Escalated" fill="#E11D48" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </Card>

                <Card className="lg:col-span-4">
                  <CardHeader
                    title="AI vs Human Split"
                    subtitle="Ticket ownership distribution"
                  />
                  <div className="p-5">
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={handlingDistribution}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={52}
                            outerRadius={80}
                            paddingAngle={3}
                          >
                            {handlingDistribution.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="mt-2 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 text-slate-600">
                          <Bot className="h-3.5 w-3.5 text-indigo-600" /> AI Handled
                        </span>
                        <span className="font-semibold text-slate-900">{report.ai_handled_count}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 text-slate-600">
                          <Users className="h-3.5 w-3.5 text-blue-600" /> Human Handled
                        </span>
                        <span className="font-semibold text-slate-900">{report.human_handled_count}</span>
                      </div>
                    </div>
                  </div>
                </Card>
              </div>

              {/* Common Customer Issues Table */}
              <Card>
                <CardHeader
                  title="Common Customer Issues"
                  subtitle="Grouped by support category"
                />
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Category</th>
                        <th className="px-4 py-3">Tickets</th>
                        <th className="px-4 py-3">Resolved</th>
                        <th className="px-4 py-3">Escalated</th>
                        <th className="px-5 py-3 text-right">Avg First Response</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.common_issues.map((issue) => (
                        <tr key={issue.category} className="hover:bg-slate-50/60">
                          <td className="px-5 py-3 font-medium text-slate-900">{issue.category}</td>
                          <td className="px-4 py-3 text-slate-700">{issue.count}</td>
                          <td className="px-4 py-3 text-emerald-700 font-medium">{issue.resolved_count}</td>
                          <td className="px-4 py-3 text-rose-700 font-medium">{issue.escalated_count}</td>
                          <td className="px-5 py-3 text-right text-slate-600">
                            {formatDurationSeconds(issue.avg_response_seconds)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      ) : null}
    </AppLayout>
  );
}
