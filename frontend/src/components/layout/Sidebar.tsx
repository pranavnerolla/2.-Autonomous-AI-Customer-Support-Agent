import { NavLink } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  ExternalLink,
  Inbox,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";

interface SidebarProps {
  escalatedCount?: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/inbox", label: "Support Inbox", icon: Inbox },
  { to: "/handoff", label: "Human Handoff", icon: ShieldAlert, showEscalatedBadge: true },
  { to: "/knowledge", label: "Knowledge Base", icon: BookOpen },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar({
  escalatedCount = 0,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { workspaceInfo, signOut } = useAuth();
  const slug = workspaceInfo?.workspace.slug;
  const displayName = workspaceInfo?.full_name || workspaceInfo?.email || "Account";
  const initials = displayName
    .split(/\s+|@/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");

  const renderNav = (isCompact: boolean) => (
    <div
      className={`flex h-full flex-col bg-[#0B1220] text-slate-300 border-r border-slate-800/80 transition-all duration-200 ${
        isCompact ? "w-[72px]" : "w-64"
      }`}
    >
      {/* Brand Header */}
      <div
        className={`flex h-16 items-center border-b border-white/[0.07] ${
          isCompact ? "justify-center px-2" : "justify-between px-4"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-xs">
            <Sparkles className="h-4 w-4" />
          </div>
          {!isCompact && (
            <div className="min-w-0">
              <span className="text-sm font-semibold tracking-tight text-white">ResolveAI</span>
              <p className="text-[11px] text-slate-400 truncate max-w-[130px]">
                {workspaceInfo?.workspace.name ?? "Support Platform"}
              </p>
            </div>
          )}
        </div>

        {!isCompact && (
          <>
            <button
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              className="hidden lg:inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
            <button
              onClick={onCloseMobile}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {/* Expand button when collapsed */}
      {isCompact && (
        <div className="hidden lg:flex justify-center pt-3">
          <button
            onClick={onToggleCollapse}
            title="Expand sidebar"
            className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 space-y-1 px-2.5 py-4 overflow-y-auto">
        {!isCompact && (
          <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
        )}
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              title={isCompact ? item.label : undefined}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                `relative flex items-center rounded-lg py-2 text-sm font-medium transition-colors ${
                  isCompact ? "justify-center px-2" : "justify-between px-3"
                } ${
                  isActive
                    ? "bg-indigo-600/20 text-white border border-indigo-500/35"
                    : "text-slate-300 hover:bg-white/[0.06] hover:text-white border border-transparent"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? "text-indigo-400" : "text-slate-400"
                      }`}
                    />
                    {!isCompact && <span>{item.label}</span>}
                  </span>
                  {item.showEscalatedBadge && escalatedCount > 0 && (
                    isCompact ? (
                      <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />
                    ) : (
                      <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[11px] font-semibold text-rose-300">
                        {escalatedCount}
                      </span>
                    )
                  )}
                </>
              )}
            </NavLink>
          );
        })}

        {slug && (
          <div className="pt-4">
            {!isCompact && (
              <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Customer Channel
              </p>
            )}
            <a
              href={`/chat/${slug}`}
              target="_blank"
              rel="noreferrer"
              title={isCompact ? "Customer Chat Portal & Widget" : undefined}
              className={`flex items-center rounded-lg border border-white/10 bg-white/[0.04] py-2 text-xs font-medium text-blue-300 hover:bg-white/[0.08] transition-colors ${
                isCompact ? "justify-center px-2" : "justify-between px-3"
              }`}
            >
              {isCompact ? (
                <MessageSquare className="h-4 w-4" />
              ) : (
                <>
                  <span>Customer Chat Portal</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </>
              )}
            </a>
          </div>
        )}
      </nav>

      {/* Account Footer */}
      <div className="border-t border-white/[0.07] p-2.5">
        {isCompact ? (
          <div className="flex flex-col items-center gap-2">
            <div
              title={displayName}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-500/20 border border-indigo-400/30 text-xs font-semibold text-indigo-200"
            >
              {initials || "AI"}
            </div>
            <button
              onClick={() => void signOut()}
              title="Sign out"
              className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.06] hover:text-white transition-colors"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <>
            <div className="mb-2 flex items-center gap-2.5 rounded-lg bg-white/[0.04] px-2.5 py-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 border border-indigo-400/30 text-[11px] font-semibold text-indigo-200">
                {initials || "AI"}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-white">{displayName}</p>
                <p className="truncate text-[11px] text-slate-400">{workspaceInfo?.email}</p>
              </div>
            </div>
            <button
              onClick={() => void signOut()}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:bg-white/[0.06] hover:text-white transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:shrink-0">{renderNav(collapsed)}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{renderNav(false)}</div>
        </div>
      )}
    </>
  );
}
