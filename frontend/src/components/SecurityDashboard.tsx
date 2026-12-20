import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { TeamAccessPanel } from "./TeamAccessPanel";
import { PolicyEditor } from "./PolicyEditor";
import { TenantManagerPanel } from "./TenantManagerPanel";
import { useSecurity } from "../hooks/useSecurity";
import type { SecurityEventItem, VerifyReport } from "../hooks/useSecurity";
import { useIncidents } from "../hooks/useIncidents";
import { getApiUrl } from "../config";
import {
  Lock,
  Unlock,
  ShieldAlert,
  ShieldCheck,
  FileCheck2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Plus,
  UserPlus,
  X,
  Download,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Activity,
  Bot,
  Eye,
} from "lucide-react";

interface AgentSummary {
  id: string;
  name: string;
  role: string;
  is_active: boolean;
  created_at?: string | null;
  active_credential_id?: string | null;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SecurityDashboard() {
  const { operator, token } = useAuth();
  const isAdmin = operator?.role === "admin";

  const {
    lockdownEnabled,
    auditEvents,
    auditMetadata,
    loading: secLoading,
    fetchStatus,
    triggerLockdown,
    releaseLockdown,
    verifyAuditLogs,
    exportAuditLogs,
    quarantineAgent,
  } = useSecurity();

  const {
    incidents,
    loading: incLoading,
    fetchIncidents,
    createIncident,
    updateIncident,
    resolveIncident,
  } = useIncidents();

  // Live agents for quarantine dropdown & KPI summary
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(false);

  // Refreshing state
  const [refreshingAll, setRefreshingAll] = useState(false);

  // Inline feedback banner (no native alerts/confirms)
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [confirmLockdown, setConfirmLockdown] = useState(false);
  const [lockdownBusy, setLockdownBusy] = useState(false);

  // Integrity verification state
  const [verifyReport, setVerifyReport] = useState<VerifyReport | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  // Quarantine form state
  const [qAgentId, setQAgentId] = useState("");
  const [qManualMode, setQManualMode] = useState(false);
  const [qIncidentId, setQIncidentId] = useState("");
  const [qBusy, setQBusy] = useState(false);

  // Incident UI filters & modals
  const [incTab, setIncTab] = useState<"all" | "open" | "resolved">("all");
  const [incSearch, setIncSearch] = useState("");
  const [showNewInc, setShowNewInc] = useState(false);
  const [newIncTitle, setNewIncTitle] = useState("");
  const [newIncDesc, setNewIncDesc] = useState("");
  const [newIncSeverity, setNewIncSeverity] = useState("medium");
  const [newIncAgent, setNewIncAgent] = useState("");

  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState("");

  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [assignVal, setAssignVal] = useState("");

  // Audit filter & detail drawer state
  const [filterSeverity, setFilterSeverity] = useState("");
  const [filterEventType, setFilterEventType] = useState("");
  const [filterAgentId, setFilterAgentId] = useState("");
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  const showOk = (text: string) => setBanner({ type: "ok", text });
  const showErr = (text: string) => setBanner({ type: "err", text });

  const fetchAgents = useCallback(async () => {
    if (!token) return;
    setAgentsLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/agents/"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAgents(Array.isArray(data) ? data : []);
      }
    } catch {
      // Non-fatal: manual entry remains available
    } finally {
      setAgentsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchStatus();
    fetchIncidents();
    fetchAgents();
    if (isAdmin) {
      exportAuditLogs({ page: 1, limit: 100 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, token]);

  const handleRefreshAll = async () => {
    setRefreshingAll(true);
    try {
      await Promise.all([
        fetchStatus(),
        fetchIncidents(),
        fetchAgents(),
        isAdmin ? exportAuditLogs({ page: 1, limit: 100 }) : Promise.resolve(),
      ]);
      showOk("Security overview refreshed.");
    } finally {
      setRefreshingAll(false);
    }
  };

  // Derived KPI metrics
  const activeAgentCount = useMemo(
    () => agents.filter((a) => a.is_active).length,
    [agents]
  );
  const quarantinedAgentCount = useMemo(
    () => agents.filter((a) => !a.is_active).length,
    [agents]
  );
  const openIncidents = useMemo(
    () => incidents.filter((i) => i.status !== "resolved" && i.status !== "closed"),
    [incidents]
  );
  const criticalOpenCount = useMemo(
    () =>
      openIncidents.filter((i) => i.severity === "critical" || i.severity === "high").length,
    [openIncidents]
  );
  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === qAgentId.trim()) ?? null,
    [agents, qAgentId]
  );

  // Filtered incidents
  const filteredIncidents = useMemo(() => {
    const q = incSearch.trim().toLowerCase();
    return incidents.filter((inc) => {
      const closed = inc.status === "resolved" || inc.status === "closed";
      if (incTab === "open" && closed) return false;
      if (incTab === "resolved" && !closed) return false;
      if (!q) return true;
      return (
        inc.title.toLowerCase().includes(q) ||
        inc.description.toLowerCase().includes(q) ||
        inc.incident_id.toLowerCase().includes(q) ||
        (inc.assigned_to || "").toLowerCase().includes(q) ||
        (inc.affected_agent_id || "").toLowerCase().includes(q)
      );
    });
  }, [incidents, incTab, incSearch]);

  const handleLockdownToggle = async () => {
    setLockdownBusy(true);
    try {
      if (lockdownEnabled) {
        await releaseLockdown();
        showOk("System lockdown released. Normal policy evaluation restored.");
      } else {
        await triggerLockdown();
        showOk("Global lockdown enabled. All evaluation requests now fail closed.");
      }
      if (isAdmin) {
        exportAuditLogs({ page: 1, limit: 100 });
      }
    } catch (e: any) {
      showErr(e?.message || "Failed to update lockdown state.");
    } finally {
      setLockdownBusy(false);
      setConfirmLockdown(false);
    }
  };

  const handleVerifyChain = async () => {
    setVerifying(true);
    setVerifyReport(null);
    setVerifyError(null);
    try {
      setVerifyReport(await verifyAuditLogs());
    } catch (e: any) {
      setVerifyError(
        e?.response?.data?.detail?.message ||
          e?.message ||
          "Audit chain verification failed."
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleExportJson = () => {
    if (auditEvents.length === 0) {
      showErr("No audit events loaded to export.");
      return;
    }
    const payload = {
      exported_at: new Date().toISOString(),
      total_records: auditMetadata?.total_records ?? auditEvents.length,
      verification_report: verifyReport,
      events: auditEvents,
    };
    downloadFile(
      `amypo-security-audit-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      "application/json"
    );
    showOk(`Exported ${auditEvents.length} audit event(s) to JSON.`);
  };

  const handleExportCsv = () => {
    if (auditEvents.length === 0) {
      showErr("No audit events loaded to export.");
      return;
    }
    const headers = [
      "timestamp",
      "event_type",
      "severity",
      "agent_id",
      "description",
      "event_hash",
    ];
    const escape = (v: unknown) =>
      `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      headers.join(","),
      ...auditEvents.map((e) =>
        [
          e.timestamp,
          e.event_type,
          e.severity,
          e.agent_id ?? "",
          e.description,
          e.event_hash,
        ]
          .map(escape)
          .join(",")
      ),
    ];
    downloadFile(
      `amypo-security-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      rows.join("\n"),
      "text/csv;charset=utf-8;"
    );
    showOk(`Exported ${auditEvents.length} audit event(s) to CSV.`);
  };

  const handleQuarantine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qAgentId.trim() || !qIncidentId) {
      showErr("Select both an agent and a linked open incident.");
      return;
    }
    setQBusy(true);
    try {
      await quarantineAgent(qAgentId.trim(), qIncidentId);
      showOk(`Agent "${qAgentId.trim()}" quarantined and credentials revoked.`);
      setQAgentId("");
      setQIncidentId("");
      await Promise.all([
        fetchAgents(),
        isAdmin ? exportAuditLogs({ page: 1, limit: 100 }) : Promise.resolve(),
      ]);
    } catch (err: any) {
      showErr(err?.message || "Quarantine failed.");
    } finally {
      setQBusy(false);
    }
  };

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createIncident({
        title: newIncTitle.trim(),
        description: newIncDesc.trim(),
        severity: newIncSeverity,
        affected_agent_id: newIncAgent.trim() || undefined,
      });
      setShowNewInc(false);
      setNewIncTitle("");
      setNewIncDesc("");
      setNewIncSeverity("medium");
      setNewIncAgent("");
      showOk("Incident logged.");
    } catch (err: any) {
      showErr(err?.message || "Failed to create incident.");
    }
  };

  const handleMarkInvestigating = async (incId: string) => {
    try {
      await updateIncident(incId, { status: "investigating" });
      showOk("Incident moved to investigating.");
    } catch (err: any) {
      showErr(err?.message || "Failed to update incident status.");
    }
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingId) return;
    try {
      await resolveIncident(resolvingId, resolutionNotes.trim());
      setResolvingId(null);
      setResolutionNotes("");
      showOk("Incident marked resolved.");
    } catch (err: any) {
      showErr(err?.message || "Failed to resolve incident.");
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningId || !assignVal.trim()) return;
    try {
      await updateIncident(assigningId, { assigned_to: assignVal.trim() });
      setAssigningId(null);
      setAssignVal("");
      showOk("Incident ownership updated.");
    } catch (err: any) {
      showErr(err?.message || "Failed to assign incident.");
    }
  };

  const handleSearchAudit = () => {
    exportAuditLogs({
      severity: filterSeverity || undefined,
      event_type: filterEventType.trim() || undefined,
      agent_id: filterAgentId.trim() || undefined,
      page: 1,
      limit: 100,
    });
  };

  const handleResetAuditFilters = () => {
    setFilterSeverity("");
    setFilterEventType("");
    setFilterAgentId("");
    if (isAdmin) {
      exportAuditLogs({ page: 1, limit: 100 });
    }
  };

  const severityBadge = (s: string) => {
    if (s === "critical" || s === "high") return "badge-block";
    if (s === "medium") return "badge-warning";
    return "badge-allow";
  };

  const totalLedgerEvents = auditMetadata?.total_records ?? auditEvents.length;

  return (
    <div className="py-2 space-y-6">
      {/* Editorial Hero + Integrated KPI Strip */}
      <div
        className="rounded-2xl overflow-hidden bg-white"
        style={{ border: "1px solid var(--border)" }}
      >
        <div className="grid md:grid-cols-12 items-stretch">
          <div className="md:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0F6B5B]">
                <ShieldCheck className="w-3.5 h-3.5" />
                Governance &amp; Oversight Console
              </div>
              <h1 className="text-[26px] sm:text-[28px] font-semibold tracking-[-0.025em] text-[#122620] leading-tight">
                Security &amp; Oversight
              </h1>
              <p
                className="text-[13.5px] leading-relaxed max-w-xl"
                style={{ color: "var(--text-secondary)" }}
              >
                Control global lockdown state, quarantine compromised agents with instant
                credential revocation, triage operational incidents, and verify tamper-evident
                ledger integrity.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl"
                style={{ background: "var(--bg-base)", border: "1px solid var(--border)" }}
              >
                <span className={`badge ${lockdownEnabled ? "badge-block" : "badge-allow"}`}>
                  {lockdownEnabled ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {lockdownEnabled ? "Lockdown active" : "Normal operation"}
                </span>

                {isAdmin && (
                  <button
                    onClick={() => setConfirmLockdown(true)}
                    className={
                      lockdownEnabled
                        ? "btn-accent py-1.5 px-3 text-[12px]"
                        : "btn-danger py-1.5 px-3 text-[12px]"
                    }
                  >
                    {lockdownEnabled ? "Release lockdown" : "Lockdown"}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleRefreshAll}
                disabled={refreshingAll}
                className="btn-ghost py-2 px-3 text-[12.5px]"
                title="Refresh security metrics, agents, and incidents"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingAll ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div
            className="hidden md:block md:col-span-5 relative min-h-[250px] overflow-hidden bg-[#F4F1EA]"
            style={{ borderLeft: "1px solid var(--border)" }}
          >
            <img
              src="/security-campus-oversight.jpg"
              alt="Campus oversight team reviewing AI safety policies together"
              className="absolute inset-0 w-full h-full object-cover object-[58%_25%]"
            />
            <div
              className="absolute bottom-3.5 left-3.5 right-3.5 flex items-center justify-between px-3 py-2 rounded-xl backdrop-blur-md"
              style={{
                background: "rgba(18, 38, 32, 0.72)",
                border: "1px solid rgba(244, 241, 234, 0.18)",
              }}
            >
              <span className="inline-flex items-center gap-2 text-[11.5px] font-medium text-[#F4F1EA]">
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: lockdownEnabled ? "#F08080" : "#56D39A" }}
                />
                {lockdownEnabled ? "Override active · Fail-closed" : "Human-in-the-loop oversight"}
              </span>
              <span className="text-[11px] font-medium text-[#F4F1EA]/80">
                {activeAgentCount} active
              </span>
            </div>
          </div>
        </div>

        {/* Hairline Telemetry Strip (no nested box clutter) */}
        <div
          className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x"
          style={{
            background: "#FAF8F4",
            borderTop: "1px solid var(--border)",
            borderColor: "var(--border)",
          }}
        >
          <div className="px-6 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
              System Posture
            </div>
            <div className="mt-1 flex items-center gap-2 text-[14.5px] font-semibold text-[#122620]">
              <span
                className="w-2 h-2 rounded-full flex-shrink-0"
                style={{ background: lockdownEnabled ? "#B43434" : "#1C8A43" }}
              />
              {lockdownEnabled ? "Fail-Closed" : "Protected"}
            </div>
          </div>

          <div className="px-6 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
              Registered Agents
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-[15px] font-semibold text-[#122620]">
                {activeAgentCount} active
              </span>
              <span className="text-[12px]" style={{ color: quarantinedAgentCount > 0 ? "#962626" : "var(--text-muted)" }}>
                · {quarantinedAgentCount} quarantined
              </span>
            </div>
          </div>

          <div className="px-6 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
              Open Incidents
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-[15px] font-semibold text-[#122620]">
                {openIncidents.length} open
              </span>
              <span className="text-[12px]" style={{ color: criticalOpenCount > 0 ? "#962626" : "var(--text-muted)" }}>
                {criticalOpenCount > 0 ? `· ${criticalOpenCount} high/crit` : "· none critical"}
              </span>
            </div>
          </div>

          <div className="px-6 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
              Audit Ledger
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-[15px] font-semibold text-[#122620]">
                {isAdmin ? `${totalLedgerEvents} events` : "Admin only"}
              </span>
              {verifyReport && (
                <span
                  className={`text-[12px] font-medium ${
                    verifyReport.valid ? "text-[#0B5D40]" : "text-[#962626]"
                  }`}
                >
                  · {verifyReport.valid ? "Verified" : "Alert"}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {banner && (
        <div
          className="px-4 py-3 rounded-xl text-[13px] flex items-center justify-between gap-3"
          style={
            banner.type === "ok"
              ? {
                  background: "#E3F4ED",
                  border: "1px solid #B7DEC9",
                  color: "#0B5D40",
                }
              : {
                  background: "#FBEAEA",
                  border: "1px solid #EBC2C2",
                  color: "#962626",
                }
          }
        >
          <span className="inline-flex items-center gap-2">
            {banner.type === "ok" ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            )}
            {banner.text}
          </span>
          <button
            onClick={() => setBanner(null)}
            className="opacity-70 hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Agent Quarantine + Record Integrity Audit */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Agent Quarantine */}
        <div className="glass-panel rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[15.5px] font-semibold text-[#122620] flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#B43434]" />
                  Agent Quarantine
                </h2>
                <p className="text-[12.5px] mt-1" style={{ color: "var(--text-secondary)" }}>
                  Disable a compromised agent immediately and revoke all active credentials.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQManualMode((prev) => !prev);
                  setQAgentId("");
                }}
                className="text-[11.5px] font-medium text-[#0F6B5B] hover:underline whitespace-nowrap"
              >
                {qManualMode ? "Pick from list" : "Enter ID manually"}
              </button>
            </div>
          </div>

          <form onSubmit={handleQuarantine} className="space-y-3.5">
            <div>
              <label
                className="block text-[12px] font-medium mb-1"
                style={{ color: "var(--text-secondary)" }}
              >
                Target Agent
              </label>
              {qManualMode ? (
                <input
                  type="text"
                  value={qAgentId}
                  onChange={(e) => setQAgentId(e.target.value)}
                  placeholder="Enter agent identifier"
                  className="input-field h-10"
                />
              ) : (
                <select
                  value={qAgentId}
                  onChange={(e) => setQAgentId(e.target.value)}
                  className="input-field h-10"
                  disabled={agentsLoading && agents.length === 0}
                >
                  <option value="">
                    {agentsLoading ? "Loading registered agents…" : "Select an agent…"}
                  </option>
                  {agents.map((ag) => (
                    <option key={ag.id} value={ag.id}>
                      {ag.name} ({ag.id}) — {ag.role}
                      {!ag.is_active ? " [Quarantined]" : ""}
                    </option>
                  ))}
                </select>
              )}

              {selectedAgent && (
                <div
                  className="mt-2 px-3 py-2 rounded-lg flex items-center justify-between text-[12px]"
                  style={{ background: "#F4F1EA", border: "1px solid var(--border)" }}
                >
                  <span className="inline-flex items-center gap-1.5 text-[#122620] font-medium">
                    <Bot className="w-3.5 h-3.5 text-[#0F6B5B]" />
                    {selectedAgent.name} ·{" "}
                    <span className="font-normal" style={{ color: "var(--text-secondary)" }}>
                      {selectedAgent.role}
                    </span>
                  </span>
                  <span
                    className={`badge ${
                      selectedAgent.is_active ? "badge-allow" : "badge-block"
                    }`}
                  >
                    {selectedAgent.is_active ? "Active" : "Quarantined"}
                  </span>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  className="block text-[12px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Linked open incident
                </label>
                {openIncidents.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setShowNewInc(true)}
                    className="text-[11.5px] font-medium text-[#0F6B5B] hover:underline"
                  >
                    + Log incident first
                  </button>
                )}
              </div>
              <select
                value={qIncidentId}
                onChange={(e) => setQIncidentId(e.target.value)}
                className="input-field h-10"
              >
                <option value="">
                  {openIncidents.length === 0
                    ? "No open incidents available"
                    : "Select open incident…"}
                </option>
                {openIncidents.map((inc) => (
                  <option key={inc.incident_id} value={inc.incident_id}>
                    [{inc.severity.toUpperCase()}] {inc.title} ({inc.incident_id.slice(0, 8)})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={!isAdmin || qBusy || openIncidents.length === 0}
              className="btn-danger w-full justify-center disabled:opacity-45"
            >
              {qBusy ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Quarantining…</span>
                </>
              ) : (
                <span>Quarantine agent</span>
              )}
            </button>
          </form>
        </div>

        {/* Tamper-Evident Ledger Integrity */}
        <div className="glass-panel rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-[15.5px] font-semibold text-[#122620] flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#0F6B5B]" />
              Audit Chain Integrity
            </h2>
            <p className="text-[12.5px] mt-1" style={{ color: "var(--text-secondary)" }}>
              Recompute every chronological link across the event ledger to confirm zero tampering.
            </p>
          </div>

          <div
            className="relative rounded-xl overflow-hidden min-h-[152px] flex flex-col items-center justify-center text-center p-5"
            style={{ border: "1px solid var(--border)" }}
          >
            <img
              src="/security-audit-seal.jpg"
              alt="Interlocking botanical pine, emerald glass, and brass integrity rings"
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "linear-gradient(180deg, rgba(250,248,244,0.72) 0%, rgba(244,241,234,0.88) 100%)",
              }}
            />

            <div className="relative z-10 space-y-1.5">
              {verifying ? (
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/85 text-[13px] font-medium text-[#122620] border border-[#DFDBD2]">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#0F6B5B]" />
                  Verifying ledger chain…
                </div>
              ) : verifyReport ? (
                <div className="px-4 py-3 rounded-xl bg-white/90 border border-[#DFDBD2] shadow-sm space-y-1">
                  <div
                    className={`inline-flex items-center gap-1.5 text-[14px] font-semibold ${
                      verifyReport.valid ? "text-[#0B5D40]" : "text-[#962626]"
                    }`}
                  >
                    {verifyReport.valid ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" />
                    )}
                    {verifyReport.valid ? "Ledger integrity verified" : "Integrity alert detected"}
                  </div>
                  <div className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                    {verifyReport.events_checked} events checked ·{" "}
                    {new Date(verifyReport.verified_at).toLocaleTimeString()}
                  </div>
                  {!verifyReport.valid && verifyReport.first_invalid_event_id && (
                    <div className="text-[11.5px] mono text-[#962626]">
                      First mismatch: {verifyReport.first_invalid_event_id.slice(0, 12)}…
                    </div>
                  )}
                </div>
              ) : verifyError ? (
                <div className="px-4 py-2.5 rounded-lg bg-[#FBEAEA]/95 border border-[#EBC2C2] text-[12.5px] text-[#962626]">
                  {verifyError}
                </div>
              ) : (
                <div className="px-4 py-2.5 rounded-xl bg-white/85 border border-[#DFDBD2] text-[12.5px] font-medium text-[#3E524C]">
                  Run verification to inspect {isAdmin ? `${totalLedgerEvents} ledger event(s)` : "ledger state"}.
                </div>
              )}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            <button
              onClick={handleVerifyChain}
              disabled={!isAdmin || verifying}
              className="btn-primary justify-center disabled:opacity-45"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${verifying ? "animate-spin" : ""}`} />
              <span>Verify chain</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              disabled={!isAdmin || auditEvents.length === 0}
              className="btn-ghost justify-center disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
          </div>
        </div>
      </div>

      {/* Operational Incidents */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div
          className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-[15.5px] font-semibold text-[#122620] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#B4690E]" />
              Operational Incidents
            </h2>

            <div
              className="inline-flex rounded-lg p-0.5 text-[12px]"
              style={{ background: "var(--bg-base)", border: "1px solid var(--border)" }}
            >
              {(
                [
                  { id: "all", label: `All (${incidents.length})` },
                  { id: "open", label: `Open (${openIncidents.length})` },
                  { id: "resolved", label: `Resolved (${incidents.length - openIncidents.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setIncTab(tab.id)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    incTab === tab.id
                      ? "bg-white text-[#122620] shadow-sm"
                      : "text-[#5E706A] hover:text-[#122620]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#5E706A]" />
              <input
                type="text"
                value={incSearch}
                onChange={(e) => setIncSearch(e.target.value)}
                placeholder="Search incidents…"
                className="input-field h-9 pl-8 pr-3 text-[12px] w-48"
              />
            </div>
            <button onClick={() => setShowNewInc(true)} className="btn-primary py-1.5 px-3 text-[12.5px] h-9">
              <Plus className="w-3.5 h-3.5" />
              <span>New incident</span>
            </button>
          </div>
        </div>

        {incLoading ? (
          <div className="p-5 space-y-2">
            {[1, 2].map((n) => (
              <div key={n} className="skeleton h-12" />
            ))}
          </div>
        ) : filteredIncidents.length === 0 ? (
          <div className="py-10 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
            {incidents.length === 0
              ? "No operational incidents logged."
              : "No incidents match the current filter."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px] border-collapse">
              <thead>
                <tr
                  className="text-[11px] uppercase tracking-[0.06em]"
                  style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}
                >
                  <th className="px-5 py-3">ID</th>
                  <th className="px-5 py-3">Incident</th>
                  <th className="px-5 py-3">Severity</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Owner</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {filteredIncidents.map((inc) => {
                  const closed = inc.status === "resolved" || inc.status === "closed";
                  return (
                    <tr key={inc.incident_id} className="hover:bg-[#F7F4EE] transition-colors">
                      <td className="px-5 py-3.5 mono whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                        {inc.incident_id.slice(0, 8)}
                      </td>
                      <td className="px-5 py-3.5 max-w-md">
                        <div className="font-semibold text-[#122620] flex flex-wrap items-center gap-2">
                          <span>{inc.title}</span>
                          {inc.affected_agent_id && (
                            <span
                              className="text-[10.5px] px-2 py-0.5 rounded-full font-medium mono"
                              style={{
                                background: "#F4F1EA",
                                color: "#3E524C",
                                border: "1px solid var(--border)",
                              }}
                            >
                              {inc.affected_agent_id}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] mt-0.5 line-clamp-2" style={{ color: "var(--text-secondary)" }}>
                          {inc.description}
                        </div>
                        {inc.resolution_notes && (
                          <div className="text-[11.5px] mt-1.5 font-medium text-[#0B5D40]">
                            Resolved: {inc.resolution_notes}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className={`badge ${severityBadge(inc.severity)}`}>
                          {inc.severity}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className={`badge ${closed ? "badge-allow" : "badge-warning"}`}>
                          {inc.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-[12px]" style={{ color: "var(--text-secondary)" }}>
                        {inc.assigned_to || "Unassigned"}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {!closed && (
                          <div className="inline-flex items-center gap-1.5">
                            {isAdmin && inc.status === "open" && (
                              <button
                                onClick={() => handleMarkInvestigating(inc.incident_id)}
                                className="btn-ghost py-1 px-2 text-[11.5px]"
                                title="Mark as investigating"
                              >
                                <Eye className="w-3 h-3" />
                                Investigate
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                onClick={() => {
                                  setAssigningId(inc.incident_id);
                                  setAssignVal(inc.assigned_to || "");
                                }}
                                className="btn-ghost py-1 px-2 text-[11.5px]"
                              >
                                <UserPlus className="w-3 h-3" />
                                Assign
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setResolvingId(inc.incident_id);
                                setResolutionNotes("");
                              }}
                              className="btn-accent py-1 px-2.5 text-[11.5px]"
                            >
                              Resolve
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Security Event Log */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div
          className="px-5 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div>
            <h2 className="text-[15.5px] font-semibold text-[#122620]">Security Event Log</h2>
            <p className="text-[12px] mt-0.5" style={{ color: "var(--text-muted)" }}>
              {totalLedgerEvents} chained event(s) · Click any row to inspect details
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterSeverity}
              onChange={(e) => setFilterSeverity(e.target.value)}
              className="input-field h-9 py-0 px-3 text-[12px] w-auto"
            >
              <option value="">All severities</option>
              <option value="info">Info</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <input
              type="text"
              value={filterEventType}
              onChange={(e) => setFilterEventType(e.target.value)}
              placeholder="Event type…"
              className="input-field h-9 py-0 px-3 text-[12px] w-36"
            />
            <input
              type="text"
              value={filterAgentId}
              onChange={(e) => setFilterAgentId(e.target.value)}
              placeholder="Agent ID…"
              className="input-field h-9 py-0 px-3 text-[12px] w-32"
            />
            <button
              onClick={handleSearchAudit}
              disabled={!isAdmin}
              className="btn-primary h-9 py-0 px-3 text-[12px] disabled:opacity-45"
            >
              <Search className="w-3.5 h-3.5" />
              Filter
            </button>
            <button
              type="button"
              onClick={handleResetAuditFilters}
              disabled={!isAdmin}
              className="btn-ghost h-9 py-0 px-2.5 text-[12px] disabled:opacity-45"
              title="Reset filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!isAdmin || auditEvents.length === 0}
              className="btn-ghost h-9 py-0 px-3 text-[12px] disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>

        {!isAdmin ? (
          <div className="py-10 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
            Administrator access is required to view exported security events.
          </div>
        ) : secLoading ? (
          <div className="p-5 space-y-2">
            {[1, 2, 3].map((n) => (
              <div key={n} className="skeleton h-10" />
            ))}
          </div>
        ) : auditEvents.length === 0 ? (
          <div className="py-10 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
            No matching security events.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-left text-[12px] border-collapse">
              <thead
                className="sticky top-0 text-[10.5px] uppercase tracking-[0.06em] z-10"
                style={{
                  background: "var(--bg-surface)",
                  color: "var(--text-muted)",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <tr>
                  <th className="px-5 py-2.5">Time</th>
                  <th className="px-5 py-2.5">Type</th>
                  <th className="px-5 py-2.5">Severity</th>
                  <th className="px-5 py-2.5">Description</th>
                  <th className="px-5 py-2.5 text-right">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {auditEvents.map((evt: SecurityEventItem) => {
                  const isOpen = expandedEventId === evt.event_id;
                  return (
                    <React.Fragment key={evt.event_id}>
                      <tr
                        onClick={() =>
                          setExpandedEventId(isOpen ? null : evt.event_id)
                        }
                        className="hover:bg-[#F7F4EE] cursor-pointer transition-colors"
                      >
                        <td
                          className="px-5 py-3 mono whitespace-nowrap"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {new Date(evt.timestamp).toLocaleString()}
                        </td>
                        <td className="px-5 py-3 font-semibold text-[#122620]">
                          {evt.event_type}
                        </td>
                        <td className="px-5 py-3">
                          <span className={`badge ${severityBadge(evt.severity)}`}>
                            {evt.severity}
                          </span>
                        </td>
                        <td className="px-5 py-3" style={{ color: "var(--text-secondary)" }}>
                          {evt.description}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 mono font-medium text-[#0F6B5B]">
                            {evt.event_hash?.slice(0, 10)}…
                            {isOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </span>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr style={{ background: "#FAF8F4" }}>
                          <td colSpan={5} className="px-5 py-3.5">
                            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[11.5px]">
                              <div>
                                <div className="uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
                                  Source
                                </div>
                                <div className="mt-0.5 font-medium text-[#122620]">
                                  {evt.source || "—"}
                                </div>
                              </div>
                              <div>
                                <div className="uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
                                  Agent / Operator
                                </div>
                                <div className="mt-0.5 mono text-[#122620]">
                                  {evt.agent_id || evt.operator_id || "—"}
                                </div>
                              </div>
                              <div>
                                <div className="uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
                                  Event ID
                                </div>
                                <div className="mt-0.5 mono text-[#122620] break-all">
                                  {evt.event_id}
                                </div>
                              </div>
                              <div>
                                <div className="uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
                                  Previous Link
                                </div>
                                <div className="mt-0.5 mono text-[#0F6B5B] break-all">
                                  {evt.previous_event_hash?.slice(0, 20) || "GENESIS"}…
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirm Lockdown Modal */}
      {confirmLockdown && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/45 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-md rounded-2xl p-6 space-y-4 shadow-2xl bg-white"
            style={{ border: "1px solid var(--border)" }}
          >
            <div className="flex items-start gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{
                  background: lockdownEnabled ? "#E3F4ED" : "#FBEAEA",
                  color: lockdownEnabled ? "#0B5D40" : "#962626",
                }}
              >
                {lockdownEnabled ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              </div>
              <div>
                <h3 className="text-[16px] font-semibold text-[#122620]">
                  {lockdownEnabled ? "Release global lockdown?" : "Enable global lockdown?"}
                </h3>
                <p className="text-[13px] mt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {lockdownEnabled
                    ? "Normal policy evaluation will resume immediately for all active agents."
                    : `All incoming action evaluations across ${activeAgentCount} active agent(s) will fail closed until lockdown is released.`}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmLockdown(false)}
                disabled={lockdownBusy}
                className="btn-ghost"
              >
                Cancel
              </button>
              <button
                onClick={handleLockdownToggle}
                disabled={lockdownBusy}
                className={lockdownEnabled ? "btn-accent" : "btn-danger"}
              >
                {lockdownBusy
                  ? "Updating…"
                  : lockdownEnabled
                  ? "Unlock system"
                  : "Confirm lockdown"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Incident Modal */}
      {showNewInc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/45 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-lg rounded-2xl p-6 space-y-4 shadow-2xl bg-white"
            style={{ border: "1px solid var(--border)" }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#122620]">Log Operational Incident</h3>
              <button
                onClick={() => setShowNewInc(false)}
                className="text-[#5E706A] hover:text-[#122620]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateIncident} className="space-y-4">
              <div>
                <label className="block text-[12px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  Title
                </label>
                <input
                  required
                  minLength={3}
                  value={newIncTitle}
                  onChange={(e) => setNewIncTitle(e.target.value)}
                  placeholder="Brief incident summary"
                  className="input-field h-10"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                  Description
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={newIncDesc}
                  onChange={(e) => setNewIncDesc(e.target.value)}
                  placeholder="Describe the observed behavior and scope…"
                  className="input-field"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                    Severity
                  </label>
                  <select
                    value={newIncSeverity}
                    onChange={(e) => setNewIncSeverity(e.target.value)}
                    className="input-field h-10"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                    Affected agent (optional)
                  </label>
                  <select
                    value={newIncAgent}
                    onChange={(e) => setNewIncAgent(e.target.value)}
                    className="input-field h-10"
                  >
                    <option value="">None specified</option>
                    {agents.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        {ag.name} ({ag.id})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewInc(false)} className="btn-ghost">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Create incident
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resolve Incident Modal */}
      {resolvingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/45 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-md rounded-2xl p-6 space-y-4 shadow-2xl bg-white"
            style={{ border: "1px solid var(--border)" }}
          >
            <h3 className="text-[16px] font-semibold text-[#122620]">Resolve Incident</h3>
            <form onSubmit={handleResolveSubmit} className="space-y-4">
              <textarea
                required
                rows={4}
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                placeholder="Document findings and containment actions…"
                className="input-field"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResolvingId(null)} className="btn-ghost">
                  Cancel
                </button>
                <button type="submit" className="btn-accent">
                  Mark resolved
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Incident Modal */}
      {assigningId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/45 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-md rounded-2xl p-6 space-y-4 shadow-2xl bg-white"
            style={{ border: "1px solid var(--border)" }}
          >
            <h3 className="text-[16px] font-semibold text-[#122620]">Assign Incident</h3>
            <form onSubmit={handleAssignSubmit} className="space-y-4">
              <input
                required
                value={assignVal}
                onChange={(e) => setAssignVal(e.target.value)}
                placeholder="Enter reviewer username"
                className="input-field h-10"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAssigningId(null)} className="btn-ghost">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Assign
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Configurable Permission Policy Editor (PS3) */}
      <PolicyEditor />

      {/* Admin-only Team & Role Management */}
      <TeamAccessPanel />

      <TenantManagerPanel />
    </div>
  );
}
