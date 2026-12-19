import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import {
  Bell,
  Check,
  CheckCheck,
  ChevronRight,
  Clock,
  ShieldAlert,
  WifiOff,
  X,
  AlertTriangle,
} from "lucide-react";
import type { ApprovalRequest } from "../hooks/useApprovalsWS";
import type { AuditLogItem } from "../hooks/useAuditLogs";
import type { HealthStatus } from "../hooks/useHealth";
import { getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";

type FilterTab = "all" | "pending" | "alerts";

interface NotificationItem {
  id: string;
  kind: "pending" | "alert" | "system";
  title: string;
  subtitle: string;
  meta: string;
  timestamp: string | null;
  severity: "amber" | "red" | "teal";
  approvalId?: string;
  targetTab: "monitor" | "security";
}

interface NotificationCenterProps {
  queue: ApprovalRequest[];
  logs: AuditLogItem[];
  health: HealthStatus | null;
  wsConnected: boolean;
  onNavigate: (tab: "monitor" | "security") => void;
  onRemoveApproval: (approvalId: string) => void;
  onRefetchPending: () => void;
  onRefetchLogs: () => void;
}

const LEGACY_READ_STORAGE_KEY = "aura_read_notifications_v1";

function getReadStorageKey(accountKey: string): string {
  return `amypo_read_notifications_v1:${accountKey}`;
}

function loadReadIds(storageKey: string): Set<string> {
  try {
    localStorage.removeItem(LEGACY_READ_STORAGE_KEY);
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.slice(-200)) : new Set();
  } catch {
    return new Set();
  }
}

function saveReadIds(storageKey: string, ids: Set<string>) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Array.from(ids).slice(-200)));
  } catch {
    // ignore storage quota errors
  }
}

function formatRelativeTime(value: string | null): string {
  if (!value) return "Just now";
  const ts = new Date(value).getTime();
  if (Number.isNaN(ts)) return "Recent";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function NotificationCenter({
  queue,
  logs,
  health,
  wsConnected,
  onNavigate,
  onRemoveApproval,
  onRefetchPending,
  onRefetchLogs,
}: NotificationCenterProps) {
  const { token, operator, hasPermission } = useAuth();
  const readStorageKey = getReadStorageKey(operator?.id || operator?.username || "anonymous");
  const canDecide = hasPermission("approvals:decide");
  const canViewSecurity = hasPermission("audit:verify") || hasPermission("security:lockdown");
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadIds(readStorageKey));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setReadIds(loadReadIds(readStorageKey));
  }, [readStorageKey]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const notifications = useMemo<NotificationItem[]>(() => {
    const items: NotificationItem[] = [];

    if (health && health.services?.database !== "healthy") {
      items.push({
        id: "system:db-health",
        kind: "system",
        title: "Database connection degraded",
        subtitle: `Current status: ${health.services?.database || "unknown"}. Some live views may be delayed.`,
        meta: "System health",
        timestamp: health.timestamp || null,
        severity: "red",
        targetTab: "monitor",
      });
    }

    for (const req of queue) {
      items.push({
        id: `pending:${req.approval_id}`,
        kind: "pending",
        title: `${req.action.replace(/_/g, " ")}`,
        subtitle: req.reason || "Awaiting human review before execution.",
        meta: `${req.agent_id} · ${(req.risk_level || "medium").toUpperCase()} risk`,
        timestamp: req.requested_at || null,
        severity: "amber",
        approvalId: req.approval_id,
        targetTab: "monitor",
      });
    }

    const alertLogs = logs
      .filter(
        (l) =>
          l.decision === "block" ||
          l.decision === "deny" ||
          l.risk_level?.toLowerCase() === "high"
      )
      .slice(0, 10);

    for (const log of alertLogs) {
      const blocked = log.decision === "block" || log.decision === "deny";
      items.push({
        id: `log:${log.id}`,
        kind: "alert",
        title: `${blocked ? "Blocked" : "High-risk"}: ${log.action.replace(/_/g, " ")}`,
        subtitle: log.reason || "Flagged by AMYPO Campus policy and risk engine.",
        meta: `${log.agent_id} · ${log.decision.replace(/_/g, " ")}`,
        timestamp: log.evaluated_at || log.requested_at || null,
        severity: blocked ? "red" : "amber",
        targetTab: "security",
      });
    }

    return items;
  }, [queue, logs, health]);

  const pendingCount = useMemo(
    () => notifications.filter((n) => n.kind === "pending").length,
    [notifications]
  );

  const alertCount = useMemo(
    () => notifications.filter((n) => n.kind === "alert" || n.kind === "system").length,
    [notifications]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readIds.has(n.id)).length,
    [notifications, readIds]
  );

  const visibleItems = useMemo(() => {
    if (filter === "pending") return notifications.filter((n) => n.kind === "pending");
    if (filter === "alerts") return notifications.filter((n) => n.kind === "alert" || n.kind === "system");
    return notifications;
  }, [notifications, filter]);

  const markRead = (id: string) => {
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      saveReadIds(readStorageKey, next);
      return next;
    });
  };

  const markAllRead = () => {
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const n of notifications) next.add(n.id);
      saveReadIds(readStorageKey, next);
      return next;
    });
  };

  const handleOpenItem = (item: NotificationItem) => {
    markRead(item.id);
    setOpen(false);
    onNavigate(item.targetTab);
  };

  const handleQuickResolve = async (approvalId: string, status: "approved" | "denied") => {
    if (!token) {
      setFeedback({
        type: "error",
        text: "Please sign in to approve or deny requests.",
      });
      return;
    }

    setBusyId(approvalId);
    setFeedback(null);
    try {
      await axios.post(
        getApiUrl("/api/v1/approve-action"),
        { approval_id: approvalId, status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      markRead(`pending:${approvalId}`);
      onRemoveApproval(approvalId);
      onRefetchPending();
      onRefetchLogs();
      setFeedback({
        type: "success",
        text: status === "approved" ? "Action approved." : "Action denied.",
      });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setFeedback({
        type: "error",
        text: typeof detail === "string" ? detail : "Unable to update approval status.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const badgeCount = pendingCount > 0 ? pendingCount : unreadCount;

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative p-2 rounded-lg transition-colors"
        style={{
          border: `1px solid ${open ? "#0F6B5B" : pendingCount > 0 ? "#EBD0A2" : "var(--border)"}`,
          background: open ? "#E3F2EE" : pendingCount > 0 ? "#FDF2DF" : "#FFFFFF",
          color: open ? "#0F6B5B" : pendingCount > 0 ? "#8A4F07" : "var(--text-secondary)",
        }}
        aria-expanded={open}
        aria-label="Notifications"
        title={
          pendingCount > 0
            ? `${pendingCount} pending review(s)`
            : unreadCount > 0
            ? `${unreadCount} unread notification(s)`
            : "Notifications"
        }
      >
        <Bell className="w-3.5 h-3.5" />
        {badgeCount > 0 && (
          <span
            className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center leading-none"
            style={{
              background: pendingCount > 0 ? "#B4690E" : "#0F6B5B",
              color: "#FFFFFF",
            }}
          >
            {badgeCount > 9 ? "9+" : badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 w-[380px] max-w-[calc(100vw-2rem)] rounded-xl shadow-2xl animate-fade-in z-50 bg-white overflow-hidden"
          style={{ border: "1px solid var(--border)" }}
          role="dialog"
          aria-label="Notifications panel"
        >
          {/* Header */}
          <div
            className="px-4 py-3 flex items-center justify-between gap-2"
            style={{ borderBottom: "1px solid var(--border)", background: "#FAF8F4" }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-[13.5px] font-semibold text-[#122620]">Notifications</h3>
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold"
                style={{
                  background: wsConnected ? "#E3F4ED" : "#FDF2DF",
                  color: wsConnected ? "#0B5D40" : "#8A4F07",
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: wsConnected ? "#0F6B5B" : "#B4690E" }}
                />
                {wsConnected ? "Live" : "Syncing"}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[#0F6B5B] hover:bg-[#E3F2EE] transition-colors"
                >
                  <CheckCheck className="w-3 h-3" />
                  <span>Mark all read</span>
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                className="p-1 rounded-md text-[#5A6C66] hover:bg-[#ECE7DC] transition-colors"
                aria-label="Close notifications"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Filter tabs */}
          <div
            className="px-4 flex items-center gap-4 text-[12px] font-medium"
            style={{ borderBottom: "1px solid var(--border)" }}
          >
            {(
              [
                { id: "all", label: "All", count: notifications.length },
                { id: "pending", label: "Pending", count: pendingCount },
                { id: "alerts", label: "Alerts", count: alertCount },
              ] as { id: FilterTab; label: string; count: number }[]
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setFilter(tab.id)}
                  className="relative py-2.5 flex items-center gap-1.5 transition-colors"
                  style={{
                    color: active ? "#122620" : "#6A7A74",
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  <span>{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold"
                      style={{
                        background:
                          tab.id === "pending" && tab.count > 0
                            ? "#FDF2DF"
                            : active
                            ? "#E3F2EE"
                            : "#F1ECE3",
                        color:
                          tab.id === "pending" && tab.count > 0
                            ? "#8A4F07"
                            : active
                            ? "#0F6B5B"
                            : "#5A6C66",
                      }}
                    >
                      {tab.count}
                    </span>
                  )}
                  {active && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full"
                      style={{ background: "#0F6B5B" }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Feedback banner */}
          {feedback && (
            <div
              className="px-4 py-2 text-[11.5px] font-medium flex items-center justify-between gap-2"
              style={{
                background: feedback.type === "error" ? "#FBEAEA" : "#E3F4ED",
                color: feedback.type === "error" ? "#962626" : "#0B5D40",
                borderBottom: "1px solid var(--border)",
              }}
            >
              <span>{feedback.text}</span>
              <button onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* List */}
          <div className="max-h-[360px] overflow-y-auto divide-y" style={{ borderColor: "var(--border)" }}>
            {visibleItems.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <div
                  className="w-9 h-9 rounded-full mx-auto mb-2.5 flex items-center justify-center"
                  style={{ background: "#F1ECE3", color: "#5A6C66" }}
                >
                  <Bell className="w-4 h-4" />
                </div>
                <p className="text-[13px] font-semibold text-[#122620]">
                  {filter === "pending"
                    ? "No pending reviews"
                    : filter === "alerts"
                    ? "No recent alerts"
                    : "You're all caught up"}
                </p>
                <p className="text-[11.5px] mt-1" style={{ color: "var(--text-muted)" }}>
                  {filter === "pending"
                    ? "Actions awaiting approval will appear here in real time."
                    : "Blocked actions and system notices appear here automatically."}
                </p>
              </div>
            ) : (
              visibleItems.map((item) => {
                const isRead = readIds.has(item.id);
                const isBusy = item.approvalId ? busyId === item.approvalId : false;

                return (
                  <div
                    key={item.id}
                    className="px-4 py-3 transition-colors hover:bg-[#FAF8F4]"
                    style={{
                      background: !isRead ? (item.kind === "pending" ? "#FFFDF8" : "#FCFDFC") : "#FFFFFF",
                    }}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className="mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{
                          background:
                            item.severity === "red"
                              ? "#FBEAEA"
                              : item.severity === "amber"
                              ? "#FDF2DF"
                              : "#E3F2EE",
                          color:
                            item.severity === "red"
                              ? "#962626"
                              : item.severity === "amber"
                              ? "#8A4F07"
                              : "#0F6B5B",
                        }}
                      >
                        {item.kind === "system" ? (
                          <WifiOff className="w-3.5 h-3.5" />
                        ) : item.kind === "pending" ? (
                          <Clock className="w-3.5 h-3.5" />
                        ) : item.severity === "red" ? (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <button
                          onClick={() => handleOpenItem(item)}
                          className="w-full text-left group"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[12.5px] font-semibold text-[#122620] capitalize leading-snug group-hover:text-[#0F6B5B] transition-colors">
                              {item.title}
                            </span>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              <span className="text-[10.5px] whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                                {formatRelativeTime(item.timestamp)}
                              </span>
                              {!isRead && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ background: item.severity === "red" ? "#962626" : "#B4690E" }}
                                />
                              )}
                            </div>
                          </div>
                          <p
                            className="text-[11.5px] mt-0.5 line-clamp-2 leading-relaxed"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {item.subtitle}
                          </p>
                          <div className="mt-1 flex items-center justify-between text-[10.5px]" style={{ color: "var(--text-muted)" }}>
                            <span className="truncate">{item.meta}</span>
                            <ChevronRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-[#0F6B5B] flex-shrink-0" />
                          </div>
                        </button>

                        {item.kind === "pending" && item.approvalId && (
                          <div className="mt-2.5 flex items-center gap-2">
                            {canDecide ? (
                              <>
                                <button
                                  disabled={isBusy}
                                  onClick={() => handleQuickResolve(item.approvalId!, "approved")}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-50"
                                  style={{
                                    background: "#E3F4ED",
                                    color: "#0B5D40",
                                    border: "1px solid #B7DEC9",
                                  }}
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{isBusy ? "Saving..." : "Approve"}</span>
                                </button>
                                <button
                                  disabled={isBusy}
                                  onClick={() => handleQuickResolve(item.approvalId!, "denied")}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-50"
                                  style={{
                                    background: "#FBEAEA",
                                    color: "#962626",
                                    border: "1px solid #EBC2C2",
                                  }}
                                >
                                  <X className="w-3 h-3" />
                                  <span>Deny</span>
                                </button>
                              </>
                            ) : (
                              <span
                                className="text-[10.5px] font-medium px-2 py-0.5 rounded-md"
                                style={{ background: "#F1ECE3", color: "#5A6C66" }}
                              >
                                Read-only · Reviewer required
                              </span>
                            )}
                            <button
                              onClick={() => handleOpenItem(item)}
                              className="ml-auto text-[11px] font-semibold text-[#0F6B5B] hover:underline"
                            >
                              Review
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div
            className="px-4 py-2.5 flex items-center justify-between text-[11.5px] font-semibold"
            style={{ borderTop: "1px solid var(--border)", background: "#FAF8F4" }}
          >
            <button
              onClick={() => {
                setOpen(false);
                onNavigate("monitor");
              }}
              className="text-[#0F6B5B] hover:underline"
            >
              Open Monitor
            </button>
            {canViewSecurity && (
              <button
                onClick={() => {
                  setOpen(false);
                  onNavigate("security");
                }}
                className="text-[#3E524C] hover:text-[#122620] hover:underline"
              >
                Security log
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
