import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { TeamAccessPanel } from "./TeamAccessPanel";
import { PolicyEditor } from "./PolicyEditor";
import { useSecurity } from "../hooks/useSecurity";
import type { VerifyReport } from "../hooks/useSecurity";
import { useIncidents } from "../hooks/useIncidents";
import {
  Lock,
  Unlock,
  ShieldAlert,
  FileCheck2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Plus,
  UserPlus,
  X,
} from "lucide-react";

export function SecurityDashboard() {
  const { operator } = useAuth();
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

  // Inline banner feedback (no alert()/confirm())
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [confirmLockdown, setConfirmLockdown] = useState(false);

  // Verification state
  const [verifyReport, setVerifyReport] = useState<VerifyReport | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  // Quarantine form state
  const [qAgentId, setQAgentId] = useState("");
  const [qIncidentId, setQIncidentId] = useState("");

  // Incident modals
  const [showNewInc, setShowNewInc] = useState(false);
  const [newIncTitle, setNewIncTitle] = useState("");
  const [newIncDesc, setNewIncDesc] = useState("");
  const [newIncSeverity, setNewIncSeverity] = useState("medium");
  const [newIncAgent, setNewIncAgent] = useState("");

  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState("");

  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [assignVal, setAssignVal] = useState("");

  // Audit filter state
  const [filterSeverity, setFilterSeverity] = useState("");
  const [filterEventType, setFilterEventType] = useState("");
  const [filterAgentId, setFilterAgentId] = useState("");

  useEffect(() => {
    fetchStatus();
    fetchIncidents();
    if (isAdmin) {
      exportAuditLogs({ page: 1, limit: 100 });
    }
  }, []);

  const showOk = (text: string) => setBanner({ type: "ok", text });
  const showErr = (text: string) => setBanner({ type: "err", text });

  const handleLockdownToggle = async () => {
    try {
      if (lockdownEnabled) {
        await releaseLockdown();
        showOk("System lockdown released. Normal policy evaluation restored.");
      } else {
        await triggerLockdown();
        showOk("Global lockdown enabled. All evaluation requests now fail closed.");
      }
    } catch (e: any) {
      showErr(e?.message || "Failed to update lockdown state.");
    } finally {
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

  const handleQuarantine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qAgentId.trim() || !qIncidentId) {
      showErr("Provide both an agent ID and a linked open incident.");
      return;
    }
    try {
      await quarantineAgent(qAgentId.trim(), qIncidentId);
      showOk(`Agent "${qAgentId.trim()}" quarantined and credentials revoked.`);
      setQAgentId("");
      setQIncidentId("");
    } catch (err: any) {
      showErr(err?.message || "Quarantine failed.");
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

  const severityBadge = (s: string) => {
    if (s === "critical" || s === "high") return "badge-block";
    if (s === "medium") return "badge-warning";
    return "badge-allow";
  };

  return (
    <div className="py-2 space-y-6">
      {/* Header + Lockdown Control */}
      <div
        className="rounded-xl overflow-hidden grid md:grid-cols-12 items-center bg-white"
        style={{ border: "1px solid var(--border)" }}
      >
        <div className="md:col-span-8 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#122620]">
              Security &amp; Oversight
            </h1>
            <p className="text-[13.5px] mt-1" style={{ color: "var(--text-secondary)" }}>
              Manage lockdown controls, agent quarantine, incidents, and record integrity.
            </p>
          </div>

          <div
            className="flex items-center gap-3 px-3.5 py-2 rounded-xl self-start sm:self-auto flex-shrink-0"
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
                {lockdownEnabled ? "Unlock" : "Lockdown"}
              </button>
            )}
          </div>
        </div>
        <div className="hidden md:block md:col-span-4 h-full min-h-[120px] overflow-hidden">
          <img
            src="/governance-sculpture.jpg"
            alt="Layered cobalt glass governance sculpture"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {banner && (
        <div
          className="px-4 py-3 rounded-lg text-[13px] flex items-center justify-between gap-3"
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
          <button onClick={() => setBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quarantine + Integrity Audit */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Agent Quarantine */}
        <div className="glass-panel rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[#122620] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#B43434]" />
              Agent Quarantine
            </h2>
            <p className="text-[12.5px] mt-1" style={{ color: "var(--text-secondary)" }}>
              Disable a compromised agent immediately and revoke all active credentials.
            </p>
          </div>

          <form onSubmit={handleQuarantine} className="space-y-3">
            <div>
              <label className="block text-[12px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Agent ID
              </label>
              <input
                type="text"
                value={qAgentId}
                onChange={(e) => setQAgentId(e.target.value)}
                placeholder="Enter agent ID"
                className="input-field h-10"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium mb-1" style={{ color: "var(--text-secondary)" }}>
                Linked open incident
              </label>
              <select
                value={qIncidentId}
                onChange={(e) => setQIncidentId(e.target.value)}
                className="input-field h-10"
              >
                <option value="">Select incident…</option>
                {incidents
                  .filter((i) => i.status !== "resolved" && i.status !== "closed")
                  .map((inc) => (
                    <option key={inc.incident_id} value={inc.incident_id}>
                      [{inc.severity}] {inc.title} ({inc.incident_id.slice(0, 8)})
                    </option>
                  ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={!isAdmin}
              className="btn-danger w-full justify-center disabled:opacity-40"
            >
              Quarantine agent
            </button>
          </form>
        </div>

        {/* Cryptographic Chain Verification */}
        <div className="glass-panel rounded-xl p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[#122620] flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#0F6B5B]" />
              Audit Chain Integrity
            </h2>
            <p className="text-[12.5px] mt-1" style={{ color: "var(--text-secondary)" }}>
              Recompute every SHA-256 link chronologically to confirm zero tampering.
            </p>
          </div>

          <div
            className="rounded-lg p-5 min-h-[124px] flex flex-col items-center justify-center text-center"
            style={{ background: "#F4F1EA", border: "1px solid var(--border)" }}
          >
            {verifying ? (
              <div className="flex items-center gap-2.5 text-[13px]" style={{ color: "var(--text-secondary)" }}>
                <RefreshCw className="w-4 h-4 animate-spin text-[#0F6B5B]" />
                Verifying hash chain…
              </div>
            ) : verifyReport ? (
              <div className="space-y-1.5">
                <div
                  className={`inline-flex items-center gap-1.5 text-[13.5px] font-semibold ${
                    verifyReport.valid ? "text-[#0B5D40]" : "text-[#962626]"
                  }`}
                >
                  {verifyReport.valid ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                  {verifyReport.valid ? "Chain integrity verified" : "Tampering detected"}
                </div>
                <div className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                  {verifyReport.events_checked} events checked ·{" "}
                  {new Date(verifyReport.verified_at).toLocaleTimeString()}
                </div>
              </div>
            ) : verifyError ? (
              <div className="text-[12.5px] text-red-400">{verifyError}</div>
            ) : (
              <span className="text-[12.5px]" style={{ color: "var(--text-muted)" }}>
                Run verification to inspect the current chain state.
              </span>
            )}
          </div>

          <button
            onClick={handleVerifyChain}
            disabled={!isAdmin || verifying}
            className="btn-ghost w-full justify-center disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${verifying ? "animate-spin" : ""}`} />
            <span>Verify SHA-256 chain</span>
          </button>
        </div>
      </div>

      {/* Incidents Table */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div
          className="px-5 py-4 flex items-center justify-between gap-3"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <h2 className="text-[15px] font-semibold text-[#122620]">Operational Incidents</h2>
          <button onClick={() => setShowNewInc(true)} className="btn-primary py-1.5 px-3 text-[12.5px]">
            <Plus className="w-3.5 h-3.5" />
            <span>New incident</span>
          </button>
        </div>

        {incLoading ? (
          <div className="p-5 space-y-2">
            {[1, 2].map((n) => (
              <div key={n} className="skeleton h-12" />
            ))}
          </div>
        ) : incidents.length === 0 ? (
          <div className="py-10 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
            No incidents logged.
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
                {incidents.map((inc) => {
                  const closed = inc.status === "resolved" || inc.status === "closed";
                  return (
                    <tr key={inc.incident_id} className="hover:bg-[#F7F4EE]">
                      <td className="px-5 py-3.5 mono" style={{ color: "var(--text-muted)" }}>
                        {inc.incident_id.slice(0, 8)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-[#122620]">{inc.title}</div>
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
                          <div className="inline-flex items-center gap-2">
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

      {/* Compliance Audit Export */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div
          className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div>
            <h2 className="text-[15px] font-semibold text-[#122620]">
              Security Event Log
            </h2>
            <p className="text-[12px] mt-0.5" style={{ color: "var(--text-muted)" }}>
              {auditMetadata?.total_records ?? auditEvents.length} chained events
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
              className="btn-ghost h-9 py-0 px-3 text-[12px] disabled:opacity-40"
            >
              <Search className="w-3.5 h-3.5" />
              Filter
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
          <div className="overflow-x-auto max-h-[380px]">
            <table className="w-full text-left text-[12px] border-collapse">
              <thead
                className="sticky top-0 text-[10.5px] uppercase tracking-[0.06em]"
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
                  <th className="px-5 py-2.5 text-right">Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {auditEvents.map((evt) => (
                  <tr key={evt.event_id} className="hover:bg-[#F7F4EE]">
                    <td className="px-5 py-3 mono whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                      {new Date(evt.timestamp).toLocaleString()}
                    </td>
                    <td className="px-5 py-3 font-semibold text-[#122620]">{evt.event_type}</td>
                    <td className="px-5 py-3">
                      <span className={`badge ${severityBadge(evt.severity)}`}>
                        {evt.severity}
                      </span>
                    </td>
                    <td className="px-5 py-3" style={{ color: "var(--text-secondary)" }}>
                      {evt.description}
                    </td>
                    <td className="px-5 py-3 text-right mono font-medium text-[#0F6B5B] whitespace-nowrap">
                      {evt.event_hash?.slice(0, 12)}…
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirm Lockdown Modal */}
      {confirmLockdown && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/40 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-md rounded-xl p-6 space-y-4 shadow-2xl bg-white"
            style={{ border: "1px solid var(--border)" }}
          >
            <h3 className="text-[16px] font-semibold text-[#122620]">
              {lockdownEnabled ? "Release global lockdown?" : "Enable global lockdown?"}
            </h3>
            <p className="text-[13px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {lockdownEnabled
                ? "Normal policy evaluation will resume immediately for all active agents."
                : "All incoming evaluation requests will fail closed until lockdown is released."}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setConfirmLockdown(false)} className="btn-ghost">
                Cancel
              </button>
              <button
                onClick={handleLockdownToggle}
                className={lockdownEnabled ? "btn-accent" : "btn-danger"}
              >
                {lockdownEnabled ? "Unlock system" : "Confirm lockdown"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Incident Modal */}
      {showNewInc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/40 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-lg rounded-xl p-6 space-y-4 shadow-2xl bg-white"
            style={{ border: "1px solid var(--border)" }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#122620]">New Incident</h3>
              <button onClick={() => setShowNewInc(false)} className="text-[#5E706A] hover:text-[#122620]">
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
                  placeholder="Describe the observed behavior…"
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
                    Agent ID (optional)
                  </label>
                  <input
                    value={newIncAgent}
                    onChange={(e) => setNewIncAgent(e.target.value)}
                    placeholder="Enter agent ID"
                    className="input-field h-10"
                  />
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/40 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-md rounded-xl p-6 space-y-4 shadow-2xl bg-white"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/40 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-md rounded-xl p-6 space-y-4 shadow-2xl bg-white"
            style={{ border: "1px solid var(--border)" }}
          >
            <h3 className="text-[16px] font-semibold text-[#122620]">Assign Incident</h3>
            <form onSubmit={handleAssignSubmit} className="space-y-4">
              <input
                required
                value={assignVal}
                onChange={(e) => setAssignVal(e.target.value)}
                placeholder="Enter username"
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
    </div>
  );
}
