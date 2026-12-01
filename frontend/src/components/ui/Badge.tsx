import React from "react";
import type { DocumentStatus, TicketPriority, TicketStatus } from "../../types";

type Tone = "slate" | "blue" | "violet" | "emerald" | "amber" | "rose";

const TONE_CLASSES: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700 border-slate-200",
  blue: "bg-blue-50 text-blue-700 border-blue-200",
  violet: "bg-indigo-50 text-indigo-700 border-indigo-200",
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-700 border-amber-200",
  rose: "bg-rose-50 text-rose-700 border-rose-200",
};

export function Badge({
  children,
  tone = "slate",
  className = "",
}: {
  children: React.ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: TicketStatus }) {
  const map: Record<TicketStatus, { label: string; tone: Tone }> = {
    open: { label: "Open", tone: "blue" },
    in_progress: { label: "In Progress", tone: "violet" },
    escalated: { label: "Escalated", tone: "rose" },
    resolved: { label: "Resolved", tone: "emerald" },
    closed: { label: "Closed", tone: "slate" },
  };
  const item = map[status];
  return <Badge tone={item.tone}>{item.label}</Badge>;
}

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  const map: Record<TicketPriority, { label: string; tone: Tone }> = {
    low: { label: "Low", tone: "slate" },
    medium: { label: "Medium", tone: "blue" },
    high: { label: "High", tone: "amber" },
    urgent: { label: "Urgent", tone: "rose" },
  };
  const item = map[priority];
  return <Badge tone={item.tone}>{item.label}</Badge>;
}

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const map: Record<DocumentStatus, { label: string; tone: Tone }> = {
    pending: { label: "Pending", tone: "slate" },
    processing: { label: "Processing", tone: "blue" },
    indexed: { label: "Indexed", tone: "emerald" },
    failed: { label: "Failed", tone: "rose" },
  };
  const item = map[status];
  return <Badge tone={item.tone}>{item.label}</Badge>;
}
