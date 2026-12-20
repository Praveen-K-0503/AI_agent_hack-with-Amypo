import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  RefreshCw,
  Search,
  Lock,
  Unlock,
  Clock,
  Check,
  X,
  ArrowUpRight,
  ChevronDown,
  AlertTriangle,
  ShieldCheck,
  Download,
  Pause,
  Play,
  Copy,
  Users,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  CartesianGrid,
} from "recharts";
import { getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";
import type { AuditLogItem } from "../hooks/useAuditLogs";
import type { ApprovalRequest } from "../hooks/useApprovalsWS";

interface MonitorViewProps {
  logs: AuditLogItem[];
  logsLoading: boolean;
  refetchLogs: () => void;
  prependLog: (log: AuditLogItem) => void;
  updateLogDecision: (id: string, decision: string) => void;
  queue: ApprovalRequest[];
  removeApproval: (id: string) => void;
  refetchPending: () => void;
  wsConnected: boolean;
  health: any;
  onNavigate: (tab: "qa" | "people" | "agents" | "models" | "security") => void;
}

interface SystemSummary {
  agentsTotal: number | null;
  agentsActive: number | null;
  openIncidents: number | null;
  modelVersion: string | null;
  driftStatus: string | null;
  lockdownEnabled: boolean;
  totalStudents: number | null;
  totalFaculty: number | null;
}

export function MonitorView({
  logs,
  logsLoading,
  refetchLogs,
  prependLog,
  updateLogDecision,
  queue,
  removeApproval,
  refetchPending,
  wsConnected,
  health,
  onNavigate,
}: MonitorViewProps) {
  const { token, operator } = useAuth();
  const isAdmin = operator?.role === "admin";

  const [searchAgent, setSearchAgent] = useState("");
  const [decisionFilter, setDecisionFilter] = useState<"ALL" | "ALLOW" | "BLOCK" | "PENDING">("ALL");
  const [riskFilter, setRiskFilter] = useState<"ALL" | "LOW" | "MEDIUM" | "HIGH">("ALL");
  const [timeWindow, setTimeWindow] = useState<"ALL" | "1H" | "24H" | "7D">("ALL");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [summary, setSummary] = useState<SystemSummary>({
    agentsTotal: null,
    agentsActive: null,
    openIncidents: null,
    modelVersion: null,
    driftStatus: null,
    lockdownEnabled: false,
    totalStudents: null,
    totalFaculty: null,
  });

  // Connect Monitor to ALL live backend subsystems
  const loadSummary = useCallback(async () => {
    if (!token) return;
    const headers = { Authorization: `Bearer ${token}` };

    const [agentsRes, incRes, modelRes, secRes, dirRes] = await Promise.allSettled([
      isAdmin ? axios.get(getApiUrl("/api/v1/agents/"), { headers, timeout: 4000 }) : Promise.reject(),
      axios.get(getApiUrl("/api/v1/incidents"), { headers, timeout: 4000 }),
      axios.get(getApiUrl("/api/v1/models/health"), { headers, timeout: 4000 }),
      axios.get(getApiUrl("/api/v1/security/status"), { headers, timeout: 4000 }),
      isAdmin ? axios.get(getApiUrl("/api/v1/admin/directory"), { headers, timeout: 4000 }) : Promise.reject(),
    ]);

    setSummary({
      agentsTotal:
        agentsRes.status === "fulfilled" && Array.isArray(agentsRes.value.data)
          ? agentsRes.value.data.length
          : null,
      agentsActive:
        agentsRes.status === "fulfilled" && Array.isArray(agentsRes.value.data)
          ? agentsRes.value.data.filter((a: any) => a.is_active).length
          : null,
      openIncidents:
        incRes.status === "fulfilled" && Array.isArray(incRes.value.data)
          ? incRes.value.data.filter((i: any) => i.status !== "resolved" && i.status !== "closed").length
          : null,
      modelVersion:
        modelRes.status === "fulfilled" ? modelRes.value.data?.active_model || null : null,
      driftStatus:
        modelRes.status === "fulfilled" ? modelRes.value.data?.drift_status || null : null,
      lockdownEnabled:
        secRes.status === "fulfilled" ? !!secRes.value.data?.lockdown_enabled : false,
      totalStudents:
        dirRes.status === "fulfilled" ? dirRes.value.data?.summary?.total_students ?? null : null,
      totalFaculty:
        dirRes.status === "fulfilled" ? dirRes.value.data?.summary?.total_faculty ?? null : null,
    });
    setLastSyncedAt(new Date());
  }, [token, isAdmin]);

  useEffect(() => {
    loadSummary();
    if (!autoRefresh) return;
    const id = window.setInterval(loadSummary, 15000);
    return () => window.clearInterval(id);
  }, [loadSummary, autoRefresh]);

  const windowedLogs = useMemo(() => {
    if (timeWindow === "ALL") return logs;
    const now = Date.now();
    const ms = timeWindow === "1H" ? 3600_000 : timeWindow === "24H" ? 86400_000 : 7 * 86400_000;
    return logs.filter((l) => {
      const ts = new Date(l.requested_at).getTime();
      return Number.isFinite(ts) && now - ts <= ms;
    });
  }, [logs, timeWindow]);

  const metrics = useMemo(() => {
    const allowed = windowedLogs.filter((l) => {
      const d = (l.decision || "").toLowerCase();
      return d === "allow" || d === "approved";
    }).length;
    const blocked = windowedLogs.filter((l) => {
      const d = (l.decision || "").toLowerCase();
      return d === "block" || d === "blocked" || d === "deny" || d === "rejected";
    }).length;
    const highRisk = windowedLogs.filter((l) => (l.risk_level || "").toLowerCase() === "high").length;
    const pending =
      queue.length > 0
        ? queue.length
        : windowedLogs.filter((l) => (l.decision || "").toLowerCase() === "require_human_approval").length;
    const total = allowed + blocked + pending;
    const allowPct = total ? Math.round((allowed / total) * 100) : 0;
    const blockPct = total ? Math.round((blocked / total) * 100) : 0;
    const pendPct = total ? Math.max(0, 100 - allowPct - blockPct) : 0;
    return { total, allowed, blocked, pending, highRisk, allowPct, blockPct, pendPct };
  }, [windowedLogs, queue]);

  const chartData = useMemo(
    () => [
      { name: "Allowed", count: metrics.allowed, color: "#0F6B5B" },
      { name: "Blocked", count: metrics.blocked, color: "#B43434" },
      { name: "Review", count: metrics.pending, color: "#B4690E" },
    ],
    [metrics]
  );

  const filteredLogs = useMemo(() => {
    return windowedLogs.filter((log) => {
      const q = searchAgent.toLowerCase();
      const matchAgent =
        log.agent_id.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        (log.reason || "").toLowerCase().includes(q);
      const matchRisk = riskFilter === "ALL" || log.risk_level.toUpperCase() === riskFilter;
      const dec = (log.decision || "").toLowerCase();
      const matchDec =
        decisionFilter === "ALL" ||
        (decisionFilter === "ALLOW" && (dec === "allow" || dec === "approved")) ||
        (decisionFilter === "BLOCK" &&
          (dec === "block" || dec === "blocked" || dec === "deny" || dec === "rejected")) ||
        (decisionFilter === "PENDING" &&
          (dec === "require_human_approval" || dec === "pending"));
      return matchAgent && matchRisk && matchDec;
    });
  }, [windowedLogs, searchAgent, riskFilter, decisionFilter]);

  const handleExportCsv = () => {
    const headers = ["Timestamp", "Actor", "Action", "Decision", "Risk Level", "Model Version", "Policy Version", "Request ID", "Reason"];
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filteredLogs.map((l) =>
      [l.requested_at, l.agent_id, l.action, l.decision, l.risk_level, l.model_version || "", l.policy_version || "", l.request_id || l.id, l.reason || ""]
        .map(escape)
        .join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `amypo-monitor-ledger-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSimulate = async (agentId: string, action: string, parameters: Record<string, any>) => {
    setSimulating(true);
    setErrorBanner("");
    try {
      const res = await axios.post(
        getApiUrl("/api/v1/actions/simulate"),
        { agent_id: agentId, action, parameters, requested_at: new Date().toISOString() },
        { timeout: 5000 }
      );
      if (res.data) {
        prependLog({
          id: res.data.request_id || `sim-${Date.now()}`,
          agent_id: agentId,
          action,
          parameters,
          decision: res.data.decision,
          risk_level: res.data.risk_level,
          reason: res.data.reason,
          requested_at: new Date().toISOString(),
          evaluated_at: new Date().toISOString(),
          model_version: res.data.model_version,
          policy_version: res.data.policy_version,
          request_id: res.data.request_id,
        });
        if (res.data.decision === "require_human_approval") {
          refetchLogs();
          refetchPending();
        }
      }
    } catch {
      setErrorBanner("Could not run live policy check. Verify the backend is running.");
    } finally {
      setSimulating(false);
    }
  };

  const handleResolve = async (approvalId: string, status: "approved" | "rejected") => {
    setProcessingId(approvalId);
    setErrorBanner("");
    try {
      await axios.post(
        getApiUrl("/api/v1/approve-action"),
        { approval_id: approvalId, status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const item = queue.find((q) => q.approval_id === approvalId);
      removeApproval(approvalId);
      if (item) {
        const match = logs.find(
          (l) =>
            l.action === item.action &&
            l.agent_id === item.agent_id &&
            l.decision === "require_human_approval"
        );
        if (match) updateLogDecision(match.id, status === "approved" ? "allow" : "block");
      }
      refetchLogs();
      refetchPending();
      loadSummary();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setErrorBanner(detail || "Could not process review decision.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleRefreshAll = () => {
    refetchLogs();
    refetchPending();
    loadSummary();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-10">
      {/* ── TOP HEADER ──────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6" style={{ borderBottom: "1px solid var(--border)" }}>
        <div>
          <div className="flex items-center gap-2 text-[11.5px] font-bold uppercase tracking-[0.1em] text-[#0F6B5B]">
            <span className={`w-1.5 h-1.5 rounded-full ${wsConnected ? "bg-[#0F6B5B] pulse-live" : "bg-[#B4690E]"}`} />
            <span>{wsConnected ? "Real-time sync" : "Auto-sync active"}</span>
          </div>
          <h1 className="text-3xl font-semibold tracking-[-0.028em] text-[#122620] mt-1.5">
            Operations Monitor
          </h1>
          <p className="text-[14px] mt-1" style={{ color: "var(--text-secondary)" }}>
            Unified view of campus requests, agent actions, approvals, and system health.
          </p>
        </div>

        {/* Inline quick triggers (subtle, non-boxy) */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleSimulate("research_bot", "read_file", { path: "syllabus.pdf" })}
            disabled={simulating}
            className="text-[12.5px] font-medium px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 transition-colors bg-[#E3F4ED] text-[#0B5D40] hover:bg-[#CEEADE] disabled:opacity-50"
          >
            <Unlock className="w-3 h-3" /> Safe read
          </button>
          <button
            onClick={() => handleSimulate("ops_bot", "execute_bash", { command: "rm -rf /var/log" })}
            disabled={simulating}
            className="text-[12.5px] font-medium px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 transition-colors bg-[#FBEAEA] text-[#962626] hover:bg-[#F5D6D6] disabled:opacity-50"
          >
            <Lock className="w-3 h-3" /> Unsafe command
          </button>
          <button
            onClick={() => handleSimulate("ops_bot", "restart_service", { service: "postgres" })}
            disabled={simulating}
            className="text-[12.5px] font-medium px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 transition-colors bg-[#FDF2DF] text-[#8A4F07] hover:bg-[#F7E3BE] disabled:opacity-50"
          >
            <Clock className="w-3 h-3" /> Request review
          </button>
          <button
            onClick={() => setAutoRefresh((v) => !v)}
            className="text-[12px] font-medium px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 transition-colors border hover:bg-[#ECE7DC]/70"
            style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
            title={autoRefresh ? "Pause 15s live polling" : "Resume 15s live polling"}
          >
            {autoRefresh ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{autoRefresh ? "Live" : "Paused"}</span>
          </button>
          <button
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="text-[12px] font-medium px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 transition-colors border hover:bg-[#ECE7DC]/70 disabled:opacity-40"
            style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
            title="Export filtered ledger to CSV"
          >
            <Download className="w-3 h-3" />
            <span>CSV</span>
          </button>
          <button
            onClick={handleRefreshAll}
            className="p-2 rounded-full transition-colors hover:bg-[#ECE7DC]"
            style={{ color: "var(--text-secondary)" }}
            title={lastSyncedAt ? `Last synced ${lastSyncedAt.toLocaleTimeString()}` : "Refresh all subsystems"}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Lockdown Alert Strip (only if active) */}
      {summary.lockdownEnabled && (
        <div
          className="px-4 py-3 rounded-lg flex items-center justify-between gap-4 text-[13px] font-medium"
          style={{ background: "#FBEAEA", borderLeft: "3px solid #B43434", color: "#962626" }}
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            System lockdown is active — incoming evaluations fail closed.
          </span>
          <button onClick={() => onNavigate("security")} className="underline font-semibold">
            Manage
          </button>
        </div>
      )}

      {errorBanner && (
        <div
          className="px-4 py-2.5 rounded-lg flex items-center justify-between text-[13px]"
          style={{ background: "#FBEAEA", color: "#962626" }}
        >
          <span>{errorBanner}</span>
          <button onClick={() => setErrorBanner("")}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* ── SEAMLESS HORIZONTAL KPI RIBBON (no separate boxes!) ─────────── */}
      <section
        className="stagger-1 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x py-1"
        style={{ borderColor: "var(--border)" }}
      >
        {[
          { label: "Total Evaluated", value: metrics.total, note: "All campus & agent events", color: "#122620" },
          { label: "Allowed", value: metrics.allowed, note: `${metrics.allowPct}% of requests`, color: "#0B5D40" },
          { label: "Blocked", value: metrics.blocked, note: `${metrics.blockPct}% prevented`, color: "#962626" },
          { label: "Awaiting Review", value: metrics.pending, note: "Active approval queue", color: "#8A4F07" },
        ].map((k, idx) => (
          <div
            key={k.label}
            className={`py-4 ${idx === 0 ? "lg:pr-8" : "lg:px-8"} ${idx % 2 === 1 ? "pl-6 lg:pl-8" : ""}`}
            style={{ borderColor: "var(--border)" }}
          >
            <div className="text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>
              {k.label}
            </div>
            <div
              className="text-4xl font-semibold tracking-[-0.03em] tabular-nums mt-1.5"
              style={{ color: k.color }}
            >
              {k.value.toLocaleString()}
            </div>
            <div className="text-[12px] mt-1" style={{ color: "var(--text-muted)" }}>
              {k.note}
            </div>
          </div>
        ))}
      </section>

      {/* ── CONNECTED SUBSYSTEM LINKS (single hairline strip) ───────────── */}
      <section
        className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4 text-[13px]"
        style={{ borderTop: "1px solid var(--border)", borderBottom: "1px solid var(--border)" }}
      >
        <button
          onClick={() => onNavigate("qa")}
          className="inline-flex items-center gap-2 hover:text-[#0F6B5B] transition-colors text-[#122620]"
        >
          <span className="status-dot online" />
          <span className="font-semibold">Assistant</span>
          <span style={{ color: "var(--text-muted)" }}>{health?.model_ready ? "Ready" : "Starting"}</span>
          <ArrowUpRight className="w-3.5 h-3.5 opacity-45" />
        </button>

        {isAdmin && (
          <button
            onClick={() => onNavigate("people")}
            className="inline-flex items-center gap-2 hover:text-[#0F6B5B] transition-colors text-[#122620]"
          >
            <Users className="w-3.5 h-3.5 text-[#0F6B5B]" />
            <span className="font-semibold">People</span>
            <span style={{ color: "var(--text-muted)" }}>
              {summary.totalStudents !== null && summary.totalFaculty !== null
                ? `${summary.totalStudents} students · ${summary.totalFaculty} faculty`
                : "Directory"}
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-45" />
          </button>
        )}

        <button
          onClick={() => onNavigate("agents")}
          className="inline-flex items-center gap-2 hover:text-[#0F6B5B] transition-colors text-[#122620]"
        >
          <span className="status-dot online" />
          <span className="font-semibold">Agents</span>
          <span style={{ color: "var(--text-muted)" }}>
            {summary.agentsActive !== null && summary.agentsTotal !== null
              ? `${summary.agentsActive} / ${summary.agentsTotal} active`
              : "Manage access"}
          </span>
          <ArrowUpRight className="w-3.5 h-3.5 opacity-45" />
        </button>

        <button
          onClick={() => onNavigate("models")}
          className="inline-flex items-center gap-2 hover:text-[#0F6B5B] transition-colors text-[#122620]"
        >
          <span
            className={`status-dot ${summary.driftStatus === "critical" ? "offline" : summary.driftStatus === "warning" ? "warning" : "online"}`}
          />
          <span className="font-semibold">Model</span>
          <span style={{ color: "var(--text-muted)" }}>
            {summary.modelVersion ? `v${summary.modelVersion} · ${summary.driftStatus || "normal"}` : "Registry"}
          </span>
          <ArrowUpRight className="w-3.5 h-3.5 opacity-45" />
        </button>

        <button
          onClick={() => onNavigate("security")}
          className="inline-flex items-center gap-2 hover:text-[#0F6B5B] transition-colors text-[#122620]"
        >
          <span className={`status-dot ${summary.openIncidents && summary.openIncidents > 0 ? "warning" : "online"}`} />
          <span className="font-semibold">Incidents</span>
          <span style={{ color: "var(--text-muted)" }}>
            {summary.openIncidents !== null ? `${summary.openIncidents} open` : "Oversight"}
          </span>
          <ArrowUpRight className="w-3.5 h-3.5 opacity-45" />
        </button>
      </section>

      {/* ── MAIN OPEN SPLIT: ACTIVITY STREAM + REVIEW QUEUE ─────────────── */}
      <div className="grid lg:grid-cols-12 gap-12 items-start">
        {/* LEFT 8 COLS: Distribution + Ledger */}
        <div className="lg:col-span-8 space-y-10 min-w-0">
          {/* Clean ratio bar + compact chart (no box framing) */}
          <section className="space-y-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[16px] font-semibold text-[#122620]">Decision breakdown</h2>
              <div className="flex items-center gap-4 text-[12px]" style={{ color: "var(--text-muted)" }}>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#0F6B5B]" /> {metrics.allowPct}% allowed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#B43434]" /> {metrics.blockPct}% blocked
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#B4690E]" /> {metrics.pendPct}% review
                </span>
              </div>
            </div>

            {/* Ultra-clean thin ratio meter */}
            <div className="h-2 w-full rounded-full overflow-hidden flex bg-[#ECE7DC]">
              <div className="h-full transition-all duration-500" style={{ width: `${metrics.allowPct}%`, background: "#0F6B5B" }} />
              <div className="h-full transition-all duration-500" style={{ width: `${metrics.blockPct}%`, background: "#B43434" }} />
              <div className="h-full transition-all duration-500" style={{ width: `${metrics.pendPct}%`, background: "#B4690E" }} />
            </div>

            <div className="h-44 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 6, right: 0, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD3" vertical={false} />
                  <XAxis dataKey="name" stroke="#3E524C" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#5E706A" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip
                    cursor={{ fill: "rgba(18,38,32,0.035)" }}
                    contentStyle={{
                      background: "#FFFFFF",
                      border: "1px solid #DDD6C8",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "#122620",
                    }}
                  />
                  <Bar dataKey="count" radius={[5, 5, 0, 0]} maxBarSize={48}>
                    {chartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Open hairline Activity Ledger */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold text-[#122620]">Activity ledger</h2>
                <p className="text-[12.5px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                  {filteredLogs.length} showing · click any row to inspect details
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-full p-0.5 bg-[#ECE7DC]/80">
                  {(["ALL", "1H", "24H", "7D"] as const).map((w) => (
                    <button
                      key={w}
                      onClick={() => setTimeWindow(w)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                        timeWindow === w ? "bg-white text-[#0F6B5B] shadow-xs" : "text-[#5E706A]"
                      }`}
                    >
                      {w === "ALL" ? "All" : w}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: "var(--text-muted)" }} />
                  <input
                    type="text"
                    placeholder="Filter actor/action…"
                    value={searchAgent}
                    onChange={(e) => setSearchAgent(e.target.value)}
                    className="input-field pl-8 h-8 text-[12px] w-40 rounded-full"
                  />
                </div>
                <select
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value as any)}
                  className="input-field h-8 py-0 text-[12px] w-auto rounded-full"
                >
                  <option value="ALL">All risks</option>
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                </select>
              </div>
            </div>

            {/* Clean underline decision filter tabs */}
            <div className="flex gap-5 text-[13px]" style={{ borderBottom: "1px solid var(--border)" }}>
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "ALLOW", label: "Allowed" },
                  { id: "BLOCK", label: "Blocked" },
                  { id: "PENDING", label: "Review" },
                ] as const
              ).map((t) => {
                const active = decisionFilter === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setDecisionFilter(t.id)}
                    className="pb-2 font-medium relative transition-colors"
                    style={{ color: active ? "#122620" : "#5E706A" }}
                  >
                    {t.label}
                    {active && (
                      <span
                        className="tab-underline-enter absolute left-0 right-0 -bottom-[1px] h-[2px]"
                        style={{ background: "#0F6B5B" }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="overflow-x-auto">
              {logsLoading ? (
                <div className="space-y-2 py-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="skeleton h-10" />
                  ))}
                </div>
              ) : filteredLogs.length === 0 ? (
                <div className="py-12 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
                  No activity matches the selected filters.
                </div>
              ) : (
                <table className="w-full text-left text-[13px] border-collapse">
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {filteredLogs.slice(0, 60).map((log) => {
                      const open = expandedId === log.id;
                      const dec = (log.decision || "").toLowerCase();
                      const isAllow = dec === "allow" || dec === "approved";
                      const isPending = dec === "require_human_approval" || dec === "pending";

                      return (
                        <Fragment key={log.id}>
                          <tr
                            onClick={() => setExpandedId(open ? null : log.id)}
                            className="row-interactive cursor-pointer"
                          >
                            <td className="py-3 pr-3 font-medium text-[#122620] whitespace-nowrap">
                              {log.agent_id}
                            </td>
                            <td className="py-3 pr-3 mono text-[12px]" style={{ color: "var(--text-secondary)" }}>
                              {log.action}
                            </td>
                            <td className="py-3 pr-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                                  isAllow
                                    ? "text-[#0B5D40]"
                                    : isPending
                                    ? "text-[#8A4F07]"
                                    : "text-[#962626]"
                                }`}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{
                                    background: isAllow ? "#0F6B5B" : isPending ? "#B4690E" : "#B43434",
                                  }}
                                />
                                {isAllow ? "Allowed" : isPending ? "Review" : "Blocked"}
                              </span>
                            </td>
                            <td className="py-3 pr-3 text-[12px] capitalize" style={{ color: "var(--text-muted)" }}>
                              {log.risk_level}
                            </td>
                            <td className="py-3 text-right mono text-[11.5px] whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                              {new Date(log.requested_at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                              })}
                              <ChevronDown
                                className={`w-3.5 h-3.5 inline-block ml-2 transition-transform ${
                                  open ? "rotate-180" : ""
                                }`}
                              />
                            </td>
                          </tr>

                          {open && (
                            <tr style={{ background: "#FAF8F4" }}>
                              <td colSpan={5} className="px-4 py-4">
                                <div className="grid sm:grid-cols-2 gap-6 text-[12.5px]">
                                  <div className="space-y-2.5">
                                    <div className="space-y-1">
                                      <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                                        Evaluation note
                                      </div>
                                      <p className="leading-relaxed text-[#122620]">{log.reason}</p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] mono">
                                      {log.model_version && (
                                        <span className="px-2 py-0.5 rounded bg-[#E3F2EE] text-[#0F6B5B]">
                                          model v{log.model_version}
                                        </span>
                                      )}
                                      {log.policy_version && (
                                        <span className="px-2 py-0.5 rounded bg-[#ECE7DC] text-[#3E524C]">
                                          policy v{log.policy_version}
                                        </span>
                                      )}
                                      <button
                                        onClick={(e) => { e.stopPropagation(); handleCopyId(log.request_id || log.id); }}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border hover:bg-white text-[#5E706A]"
                                        style={{ borderColor: "var(--border)" }}
                                      >
                                        <Copy className="w-3 h-3" />
                                        {copiedId === (log.request_id || log.id) ? "Copied ID" : `${(log.request_id || log.id).slice(0, 8)}…`}
                                      </button>
                                    </div>
                                  </div>
                                  <div className="space-y-1.5">
                                    <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                                      Parameters
                                    </div>
                                    <pre className="mono text-[11px] overflow-x-auto max-h-24" style={{ color: "var(--text-secondary)" }}>
                                      {JSON.stringify(log.parameters, null, 2)}
                                    </pre>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>

        {/* RIGHT 4 COLS: Seamless Hairline Approval Queue */}
        <aside
          className="lg:col-span-4 lg:pl-8 space-y-5"
          style={{ borderLeft: "1px solid var(--border)" }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-[#122620]">Pending review</h2>
            <span
              className="mono text-[12px] font-semibold"
              style={{ color: queue.length > 0 ? "#8A4F07" : "#0B5D40" }}
            >
              {queue.length}
            </span>
          </div>

          {queue.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <ShieldCheck className="w-6 h-6 mx-auto text-[#0F6B5B]" />
              <p className="text-[13.5px] font-medium text-[#122620]">Nothing awaiting approval</p>
              <p className="text-[12.5px]" style={{ color: "var(--text-muted)" }}>
                Elevated actions appear here automatically for sign-off.
              </p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: "var(--border)" }}>
              {queue.map((req) => (
                <div key={req.approval_id} className="py-5 first:pt-1 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-[#122620]">
                      {req.agent_id}
                    </span>
                    <span className={`badge badge-${req.risk_level}`}>{req.risk_level}</span>
                  </div>

                  <div className="mono text-[12px]" style={{ color: "#3E524C" }}>
                    {req.action}
                  </div>

                  <p className="text-[12.5px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {req.reason}
                  </p>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() => handleResolve(req.approval_id, "approved")}
                      disabled={processingId !== null}
                      className="flex-1 h-8 rounded-lg text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 bg-[#0F6B5B] text-white hover:bg-[#0A5447] transition-colors disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      onClick={() => handleResolve(req.approval_id, "rejected")}
                      disabled={processingId !== null}
                      className="flex-1 h-8 rounded-lg text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 bg-[#FBEAEA] text-[#962626] hover:bg-[#F5D6D6] transition-colors disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" /> Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
