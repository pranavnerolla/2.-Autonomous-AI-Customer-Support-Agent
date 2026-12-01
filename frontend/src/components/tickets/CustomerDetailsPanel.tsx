import { useEffect, useState } from "react";
import { Mail, Tag, Clock, AlertTriangle, UserCheck, Sparkles, Building2, History } from "lucide-react";
import { api } from "../../lib/api";
import { formatRelativeTime } from "../../lib/format";
import type { CustomerRecord, TicketDetail, TicketPriority, TicketStatus } from "../../types";
import { PriorityBadge, StatusBadge } from "../ui/Badge";
import { Button } from "../ui/Button";

export function CustomerDetailsPanel({
  ticket,
  categories = [],
  currentUserEmail = "",
  onUpdate,
  updating,
}: {
  ticket: TicketDetail;
  categories?: string[];
  currentUserEmail?: string;
  onUpdate: (patch: {
    status?: TicketStatus;
    priority?: TicketPriority;
    category?: string;
    assigned_to?: string;
  }) => void;
  updating: boolean;
}) {
  const [assigneeInput, setAssigneeInput] = useState(ticket.assigned_to ?? "");
  const [customerProfile, setCustomerProfile] = useState<CustomerRecord | null>(null);
  const [companyInput, setCompanyInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [savingCustomer, setSavingCustomer] = useState(false);

  useEffect(() => {
    let active = true;
    if (!ticket.customer_id) {
      setCustomerProfile(null);
      return;
    }
    api
      .getCustomerDetail(ticket.customer_id)
      .then((c) => {
        if (!active) return;
        setCustomerProfile(c);
        setCompanyInput(c.company || "");
        setNotesInput(c.notes || "");
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ticket.customer_id]);

  async function handleSaveCustomer() {
    if (!ticket.customer_id) return;
    setSavingCustomer(true);
    try {
      const updated = await api.updateCustomer(ticket.customer_id, {
        company: companyInput,
        notes: notesInput,
      });
      setCustomerProfile(updated);
    } finally {
      setSavingCustomer(false);
    }
  }

  return (
    <div className="space-y-5 text-sm">
      <div>
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Customer</h4>
        <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
          <p className="font-semibold text-slate-900">{ticket.customer_name}</p>
          <p className="flex items-center gap-1.5 text-xs text-slate-600 break-all">
            <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            {ticket.customer_email}
          </p>
          {customerProfile && (
            <div className="pt-1 border-t border-slate-200/80 space-y-2 text-xs">
              <p className="text-slate-500">
                Total tickets: <span className="font-semibold text-slate-800">{customerProfile.ticket_count}</span>
                {" "}({customerProfile.open_ticket_count} open)
              </p>
              <div className="flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={companyInput}
                  onChange={(e) => setCompanyInput(e.target.value)}
                  placeholder="Company name"
                  className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                />
              </div>
              <textarea
                rows={2}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="Internal customer notes..."
                className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs resize-none"
              />
              <Button
                size="sm"
                variant="outline"
                loading={savingCustomer}
                disabled={
                  companyInput === (customerProfile.company || "") &&
                  notesInput === (customerProfile.notes || "")
                }
                onClick={() => void handleSaveCustomer()}
                className="w-full"
              >
                Save Customer Record
              </Button>
            </div>
          )}
        </div>
      </div>

      {ticket.requires_human && ticket.escalation_reason && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-800">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Human Handoff Required
          </p>
          <p className="mt-1 text-xs leading-relaxed text-rose-700">{ticket.escalation_reason}</p>
        </div>
      )}

      <div className="space-y-3">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Ticket Properties
        </h4>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
          <select
            value={ticket.status}
            disabled={updating}
            onChange={(e) => onUpdate({ status: e.target.value as TicketStatus })}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="escalated">Escalated</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Priority</label>
          <select
            value={ticket.priority}
            disabled={updating}
            onChange={(e) => onUpdate({ priority: e.target.value as TicketPriority })}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
          <select
            value={ticket.category}
            disabled={updating}
            onChange={(e) => onUpdate({ category: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            {Array.from(new Set(["General", ticket.category, ...categories])).map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-medium text-slate-600">Assigned Agent</label>
            {currentUserEmail && ticket.assigned_to !== currentUserEmail && (
              <button
                type="button"
                disabled={updating}
                onClick={() => {
                  setAssigneeInput(currentUserEmail);
                  onUpdate({ assigned_to: currentUserEmail });
                }}
                className="text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
              >
                Assign to me
              </button>
            )}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={assigneeInput}
              onChange={(e) => setAssigneeInput(e.target.value)}
              placeholder="agent@company.com"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
            <Button
              size="sm"
              variant="outline"
              disabled={updating || assigneeInput.trim() === (ticket.assigned_to ?? "")}
              onClick={() => onUpdate({ assigned_to: assigneeInput.trim() })}
            >
              Save
            </Button>
          </div>
        </div>
      </div>

      <div className="space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-slate-500">
            <Tag className="h-3.5 w-3.5" /> Status
          </span>
          <StatusBadge status={ticket.status} />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">Priority</span>
          <PriorityBadge priority={ticket.priority} />
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-slate-500">
            <UserCheck className="h-3.5 w-3.5" /> Handler
          </span>
          <span className="font-medium text-slate-800 capitalize">{ticket.handled_by}</span>
        </div>
        {ticket.ai_confidence !== null && ticket.ai_confidence !== undefined && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-slate-500">
              <Sparkles className="h-3.5 w-3.5" /> AI Confidence
            </span>
            <span className="font-medium text-slate-800">
              {(ticket.ai_confidence * 100).toFixed(0)}%
            </span>
          </div>
        )}
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-slate-500">
            <Clock className="h-3.5 w-3.5" /> Created
          </span>
          <span>{new Date(ticket.created_at).toLocaleDateString()}</span>
        </div>
      </div>

      {/* Audit Trail: Assignments & Escalations */}
      {((ticket.escalations && ticket.escalations.length > 0) ||
        (ticket.assignments && ticket.assignments.length > 0)) && (
        <div className="space-y-2.5 border-t border-slate-100 pt-4">
          <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <History className="h-3.5 w-3.5" /> Audit Trail
          </h4>
          <div className="space-y-2 text-[11px] text-slate-600">
            {ticket.escalations?.map((esc) => (
              <div key={esc.id} className="rounded-md border border-rose-100 bg-rose-50/50 p-2">
                <p className="font-medium text-rose-800">
                  Escalation ({esc.status}) • {formatRelativeTime(esc.created_at)}
                </p>
                <p className="mt-0.5 text-rose-700">{esc.reason}</p>
              </div>
            ))}
            {ticket.assignments?.map((asg) => (
              <div key={asg.id} className="rounded-md border border-slate-200 bg-slate-50 p-2">
                <p className="font-medium text-slate-800">
                  Assigned to {asg.assigned_to}
                </p>
                <p className="text-slate-500">
                  By {asg.assigned_by} • {formatRelativeTime(asg.created_at)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
