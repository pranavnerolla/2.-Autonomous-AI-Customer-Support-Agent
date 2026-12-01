import React, { useEffect, useState } from "react";
import { Menu, AlertTriangle } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { useAuth } from "../../context/AuthContext";
import { api } from "../../lib/api";

const COLLAPSE_STORAGE_KEY = "resolveai_sidebar_collapsed";

export function AppLayout({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSE_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [escalatedCount, setEscalatedCount] = useState(0);
  const { workspaceInfo, workspaceError, refreshWorkspace } = useAuth();

  function handleToggleCollapse() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  useEffect(() => {
    let active = true;
    if (!workspaceInfo) return;
    api
      .getDashboard()
      .then((d) => {
        if (active) setEscalatedCount(d.escalated_tickets);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [workspaceInfo]);

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <Sidebar
        escalatedCount={escalatedCount}
        collapsed={collapsed}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-slate-900">{title}</h1>
              {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {workspaceInfo && !workspaceInfo.ai_configured && (
              <span
                title="Set OPENAI_API_KEY or GEMINI_API_KEY in backend/.env to enable AI responses and embeddings."
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                AI Key Not Configured
              </span>
            )}
            {actions}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {workspaceError ? (
            <div className="mx-auto max-w-2xl rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
              <p className="font-semibold">Workspace Connection Error</p>
              <p className="mt-1">{workspaceError}</p>
              <button
                onClick={() => void refreshWorkspace()}
                className="mt-3 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
              >
                Retry Connection
              </button>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
