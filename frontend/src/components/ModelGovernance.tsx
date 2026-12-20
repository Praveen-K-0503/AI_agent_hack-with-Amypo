import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { useModels } from "../hooks/useModels";
import { useAuth } from "../context/AuthContext";
import { getApiUrl } from "../config";
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Cpu,
  Shield,
  ShieldCheck,
  Lock,
  RotateCcw,
  X,
  Sparkles,
  Database,
  History,
  Copy,
  ShieldAlert,
} from "lucide-react";

interface AiStackStatus {
  risk_engine: {
    name: string;
    version: string;
    loaded: boolean;
    sync_status: string;
    high_threshold: number;
    medium_threshold: number;
    fail_closed: boolean;
  };
  generative_llm: {
    provider: string;
    model: string;
    base_url: string | null;
    ready: boolean;
    mode: string;
  };
  rag_engine: {
    name: string;
    knowledge_chunks: number;
    embeddings: string;
    ready: boolean;
  };
  policy_engine: {
    name: string;
    version: string;
    drift_monitoring: boolean;
    warning_threshold: number;
    critical_threshold: number;
  };
  registry_stats: {
    total_models: number;
    total_audit_events: number;
    failed_events: number;
  };
}

interface ModelAuditEventItem {
  id: string;
  model_version: string;
  previous_model_version?: string | null;
  event_type: string;
  operator_id?: string | null;
  reason?: string | null;
  success: boolean;
  timestamp?: string | null;
}

interface VerifyResult {
  model_version: string;
  artifact_exists: boolean;
  file_size_kb: number;
  expected_sha256: string;
  actual_sha256: string | null;
  checksum_valid: boolean;
  checked_at: string;
}

const fmtPct = (v?: number) =>
  typeof v === "number" ? `${(v * 100).toFixed(1)}%` : "—";

export function ModelGovernance() {
  const { models, health, loading, error, refresh, activateModel, rollbackModel } =
    useModels();
  const { operator } = useAuth();
  const isAdmin = operator?.role === "admin";

  const [aiStack, setAiStack] = useState<AiStackStatus | null>(null);
  const [auditEvents, setAuditEvents] = useState<ModelAuditEventItem[]>([]);
  const [verifyMap, setVerifyMap] = useState<Record<string, VerifyResult>>({});
  const [verifyingVersion, setVerifyingVersion] = useState<string | null>(null);

  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmType, setConfirmType] = useState<"activate" | "rollback" | "retire">("activate");
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadGovernanceExtras = useCallback(async () => {
    try {
      const [stackRes, auditRes] = await Promise.all([
        axios.get<AiStackStatus>(getApiUrl("/api/v1/models/ai-stack")),
        axios.get<ModelAuditEventItem[]>(getApiUrl("/api/v1/models/audit-events?limit=25")),
      ]);
      setAiStack(stackRes.data);
      setAuditEvents(Array.isArray(auditRes.data) ? auditRes.data : []);
    } catch {
      // Non-fatal; core registry still renders
    }
  }, []);

  useEffect(() => {
    loadGovernanceExtras();
  }, [loadGovernanceExtras]);

  const syncAll = async () => {
    setLocalError(null);
    await Promise.all([refresh(), loadGovernanceExtras()]);
  };

  const activeModelObj = models.find((m) => m.status === "active");

  const openConfirm = (type: "activate" | "rollback" | "retire", version?: string) => {
    setLocalError(null);
    setNotice(null);
    setConfirmType(type);
    if (type === "activate" && version) setSelectedModel(version);
    setShowConfirm(true);
  };

  const handleConfirm = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      if (confirmType === "activate" && selectedModel) {
        const res = await activateModel(selectedModel);
        setNotice(res?.message || `Activated model v${selectedModel}.`);
      } else if (confirmType === "rollback") {
        const res = await rollbackModel();
        setNotice(res?.message || "Rollback completed.");
      } else if (confirmType === "retire") {
        const res = await axios.post(getApiUrl("/api/v1/models/emergency-retire"));
        setNotice(res.data?.message || "Emergency retirement completed.");
      }
      await syncAll();
    } catch (err: any) {
      setLocalError(err?.response?.data?.detail || err?.message || "Operation failed.");
    } finally {
      setBusy(false);
      setShowConfirm(false);
    }
  };

  const handleVerifyIntegrity = async (version: string) => {
    setVerifyingVersion(version);
    setLocalError(null);
    try {
      const res = await axios.post<VerifyResult>(getApiUrl(`/api/v1/models/${encodeURIComponent(version)}/verify`));
      setVerifyMap((prev) => ({ ...prev, [version]: res.data }));
      setNotice(
        res.data.checksum_valid
          ? `Model v${version} integrity verified (${res.data.file_size_kb} KB, SHA-256 match).`
          : `Model v${version} failed integrity check.`
      );
      await loadGovernanceExtras();
    } catch (err: any) {
      setLocalError(err?.response?.data?.detail || `Failed to verify v${version}.`);
    } finally {
      setVerifyingVersion(null);
    }
  };

  const copyHash = async (hash?: string) => {
    if (!hash) return;
    try {
      await navigator.clipboard.writeText(hash);
      setNotice("Copied SHA-256 checksum to clipboard.");
    } catch {
      // Clipboard unavailable
    }
  };

  if (loading && models.length === 0) {
    return (
      <div className="py-6 space-y-4">
        <div className="skeleton h-10 w-64" />
        <div className="grid md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="skeleton h-28 rounded-xl" />
          ))}
        </div>
        <div className="skeleton h-52 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="py-2 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#122620]">
            Model Registry & AI Stack
          </h1>
          <p className="text-[13.5px] mt-1" style={{ color: "var(--text-secondary)" }}>
            Monitor active ML/LLM engines, drift (PSI), SHA-256 integrity, safe rollbacks, and governance audit logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={syncAll} className="btn-ghost">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync</span>
          </button>
          <button
            onClick={() => openConfirm("rollback")}
            disabled={!isAdmin}
            title={isAdmin ? "Roll back to previous compatible model" : "Admin required"}
            className="btn-ghost disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isAdmin ? <RotateCcw className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>Rollback</span>
          </button>
          <button
            onClick={() => openConfirm("retire")}
            disabled={!isAdmin || !activeModelObj}
            title={isAdmin ? "Emergency retire active model with safe fallback or lockdown" : "Admin required"}
            className="btn-danger disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Emergency Retire</span>
          </button>
        </div>
      </div>

      {/* Banners */}
      {(error || localError) && (
        <div
          className="px-4 py-3 rounded-lg text-[13px] flex items-center justify-between gap-3"
          style={{
            background: "#FBEAEA",
            border: "1px solid #EBC2C2",
            color: "#962626",
          }}
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            {error || localError}
          </span>
          <button onClick={() => setLocalError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div
          className="px-4 py-3 rounded-lg text-[13px] flex items-center justify-between gap-3"
          style={{
            background: "#E3F4ED",
            border: "1px solid #B7DEC9",
            color: "#0B5D40",
          }}
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            {notice}
          </span>
          <button onClick={() => setNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live AI Stack Overview (4 cards) */}
      {aiStack && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="glass-panel rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
                Risk Classifier
              </span>
              <Cpu className="w-4 h-4 text-[#0F6B5B]" />
            </div>
            <div className="text-[15px] font-semibold text-[#122620]">
              XGBoost · v{aiStack.risk_engine.version}
            </div>
            <div className="flex items-center justify-between text-[11.5px]">
              <span style={{ color: "var(--text-muted)" }}>
                Fail-closed: {aiStack.risk_engine.fail_closed ? "ON" : "OFF"}
              </span>
              <span className={`badge ${aiStack.risk_engine.loaded ? "badge-allow" : "badge-block"}`}>
                {aiStack.risk_engine.loaded ? "loaded" : "unloaded"}
              </span>
            </div>
          </div>

          <div className="glass-panel rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
                Generative LLM
              </span>
              <Sparkles className="w-4 h-4 text-[#0F6B5B]" />
            </div>
            <div className="text-[15px] font-semibold text-[#122620] truncate" title={aiStack.generative_llm.model}>
              {aiStack.generative_llm.model}
            </div>
            <div className="flex items-center justify-between text-[11.5px]">
              <span style={{ color: "var(--text-muted)" }}>{aiStack.generative_llm.mode}</span>
              <span className={`badge ${aiStack.generative_llm.ready ? "badge-allow" : "badge-warning"}`}>
                {aiStack.generative_llm.ready ? "ready" : "fallback"}
              </span>
            </div>
          </div>

          <div className="glass-panel rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
                Hybrid RAG Index
              </span>
              <Database className="w-4 h-4 text-[#0F6B5B]" />
            </div>
            <div className="text-[15px] font-semibold text-[#122620]">
              {aiStack.rag_engine.knowledge_chunks} chunks
            </div>
            <div className="flex items-center justify-between text-[11.5px]">
              <span style={{ color: "var(--text-muted)" }}>{aiStack.rag_engine.embeddings}</span>
              <span className={`badge ${aiStack.rag_engine.ready ? "badge-allow" : "badge-warning"}`}>
                {aiStack.rag_engine.ready ? "ready" : "empty"}
              </span>
            </div>
          </div>

          <div className="glass-panel rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
                PS3 Policy Firewall
              </span>
              <Shield className="w-4 h-4 text-[#0F6B5B]" />
            </div>
            <div className="text-[15px] font-semibold text-[#122620]">
              Rules v{aiStack.policy_engine.version}
            </div>
            <div className="flex items-center justify-between text-[11.5px]">
              <span style={{ color: "var(--text-muted)" }}>
                {aiStack.registry_stats.total_audit_events} audits
              </span>
              <span className={`badge ${aiStack.registry_stats.failed_events > 0 ? "badge-warning" : "badge-allow"}`}>
                {aiStack.registry_stats.failed_events} failed
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 3 Metric Summary Cards */}
      <div className="grid gap-5 md:grid-cols-3">
        {/* Runtime Health */}
        <div className="glass-panel rounded-xl p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
            <Cpu className="w-4 h-4 text-[#0F6B5B]" />
            Runtime Health
          </div>
          {health ? (
            <div className="space-y-2.5 text-[13px]">
              <div className="flex justify-between">
                <span style={{ color: "var(--text-muted)" }}>Active version</span>
                <span className="mono font-semibold text-[#122620]">v{health.active_model}</span>
              </div>
              <div className="flex justify-between items-center">
                <span style={{ color: "var(--text-muted)" }}>Sync status</span>
                <span
                  className={`badge ${
                    health.instance_sync === "synchronized" ? "badge-allow" : "badge-warning"
                  }`}
                >
                  {health.instance_sync}
                </span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "var(--text-muted)" }}>Integrity check</span>
                <span className={health.checksum_valid ? "text-[#0B5D40] font-semibold" : "text-[#962626] font-semibold"}>
                  {health.checksum_valid ? "Valid" : "Mismatch"}
                </span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "var(--text-muted)" }}>Artifact</span>
                <span className={health.artifact_loaded ? "text-[#0B5D40] font-semibold" : "text-[#962626] font-semibold"}>
                  {health.artifact_loaded ? "Loaded" : "Missing"}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[12.5px]" style={{ color: "var(--text-muted)" }}>
              No telemetry available yet.
            </p>
          )}
        </div>

        {/* Drift Monitor */}
        <div className="glass-panel rounded-xl p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
            <Activity className="w-4 h-4 text-[#0F6B5B]" />
            Drift Monitor (PSI)
          </div>
          {health ? (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-3xl font-bold mono text-[#122620]">
                  {Number(health.drift_score ?? 0).toFixed(3)}
                </span>
                <span
                  className={`badge ${
                    health.drift_status === "critical"
                      ? "badge-block"
                      : health.drift_status === "warning"
                      ? "badge-warning"
                      : "badge-allow"
                  }`}
                >
                  {health.drift_status}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#ECE7DC] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, Math.max(4, (health.drift_score ?? 0) * 100))}%`,
                    background:
                      health.drift_status === "critical"
                        ? "#B43434"
                        : health.drift_status === "warning"
                        ? "#B4690E"
                        : "#0F6B5B",
                  }}
                />
              </div>
              <p className="text-[11.5px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
                Warning at {aiStack?.policy_engine.warning_threshold ?? 0.10} · Critical at {aiStack?.policy_engine.critical_threshold ?? 0.25} compared to baseline input distribution.
              </p>
            </div>
          ) : (
            <p className="text-[12.5px]" style={{ color: "var(--text-muted)" }}>
              No drift data available.
            </p>
          )}
        </div>

        {/* Active Metrics */}
        <div className="glass-panel rounded-xl p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.06em]" style={{ color: "var(--text-muted)" }}>
            <Shield className="w-4 h-4 text-[#0F6B5B]" />
            Validation Metrics
          </div>
          {activeModelObj ? (
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: "Accuracy", value: fmtPct(activeModelObj.metrics?.accuracy), color: "#122620" },
                { label: "F1 Score", value: fmtPct(activeModelObj.metrics?.f1), color: "#0F6B5B" },
                { label: "False Allow", value: fmtPct(activeModelObj.metrics?.false_allow_rate), color: "#B43434" },
                { label: "False Block", value: fmtPct(activeModelObj.metrics?.false_block_rate), color: "#B4690E" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-3 rounded-lg"
                  style={{ background: "#F4F1EA", border: "1px solid var(--border)" }}
                >
                  <div className="text-[10.5px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                    {stat.label}
                  </div>
                  <div className="text-[16px] font-semibold mono mt-0.5" style={{ color: stat.color }}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[12.5px]" style={{ color: "var(--text-muted)" }}>
              No active model registered.
            </p>
          )}
        </div>
      </div>

      {/* Registry Table */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div
          className="px-5 py-4 flex items-center justify-between"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <h3 className="text-[15px] font-semibold text-[#122620]">Registered Versions</h3>
          <span className="mono text-[11.5px]" style={{ color: "var(--text-muted)" }}>
            {models.length} total
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px] border-collapse">
            <thead>
              <tr
                className="text-[11px] uppercase tracking-[0.06em]"
                style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}
              >
                <th className="px-5 py-3">Version</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Schema / Dataset</th>
                <th className="px-5 py-3">Acc / F1 / False Allow</th>
                <th className="px-5 py-3">SHA-256</th>
                <th className="px-5 py-3">Activated</th>
                <th className="px-5 py-3 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
              {models.map((m) => {
                const verCheck = verifyMap[m.model_version];
                return (
                  <tr key={m.id} className="hover:bg-[#F7F4EE] transition-colors">
                    <td className="px-5 py-3.5 mono font-semibold text-[#122620]">v{m.model_version}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`badge ${
                          m.status === "active"
                            ? "badge-allow"
                            : m.status === "candidate"
                            ? "badge-warning"
                            : ""
                        }`}
                      >
                        {m.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 mono text-[12px]" style={{ color: "var(--text-secondary)" }}>
                      v{m.feature_schema_version} · {m.dataset_version}
                    </td>
                    <td className="px-5 py-3.5 mono" style={{ color: "var(--text-secondary)" }}>
                      {fmtPct(m.metrics?.accuracy)} · {fmtPct(m.metrics?.f1)} ·{" "}
                      {fmtPct(m.metrics?.false_allow_rate)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <span className="mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                          {m.sha256 ? `${m.sha256.slice(0, 10)}…` : "—"}
                        </span>
                        {m.sha256 && (
                          <button
                            onClick={() => copyHash(m.sha256)}
                            title="Copy full SHA-256"
                            className="text-[#5E706A] hover:text-[#0F6B5B]"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        )}
                        {verCheck && (
                          <span
                            className="text-[10.5px] font-semibold"
                            style={{ color: verCheck.checksum_valid ? "#0B5D40" : "#962626" }}
                          >
                            {verCheck.checksum_valid ? "✓ OK" : "✕ FAIL"}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 mono text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                      {m.activated_at ? new Date(m.activated_at).toLocaleString() : "—"}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          disabled={!isAdmin || verifyingVersion === m.model_version}
                          onClick={() => handleVerifyIntegrity(m.model_version)}
                          title="Run SHA-256 integrity check"
                          className="btn-ghost py-1 px-2 text-[11px] disabled:opacity-40"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{verifyingVersion === m.model_version ? "…" : "Verify"}</span>
                        </button>
                        {m.status === "active" ? (
                          <span className="text-[11.5px] font-semibold text-[#0B5D40] px-1.5">Active</span>
                        ) : (
                          <button
                            disabled={!isAdmin}
                            onClick={() => openConfirm("activate", m.model_version)}
                            className="btn-ghost py-1 px-2.5 text-[11.5px] disabled:opacity-40"
                          >
                            Activate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {models.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center" style={{ color: "var(--text-muted)" }}>
                    No models found in registry.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Model Governance Audit Trail */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div
          className="px-5 py-4 flex items-center justify-between"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#0F6B5B]" />
            <h3 className="text-[15px] font-semibold text-[#122620]">Governance Audit Trail</h3>
          </div>
          <span className="mono text-[11.5px]" style={{ color: "var(--text-muted)" }}>
            Latest {auditEvents.length} events
          </span>
        </div>

        <div className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
          {auditEvents.length === 0 ? (
            <div className="px-5 py-8 text-center text-[12.5px]" style={{ color: "var(--text-muted)" }}>
              No model governance events recorded yet. Run Verify Integrity or activate a model to log events.
            </div>
          ) : (
            auditEvents.map((ev) => (
              <div key={ev.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[12.5px]">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`badge ${ev.success ? "badge-allow" : "badge-block"}`}>
                      {ev.event_type.replace(/_/g, " ")}
                    </span>
                    <span className="mono font-semibold text-[#122620]">v{ev.model_version}</span>
                    {ev.previous_model_version && (
                      <span className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                        (from v{ev.previous_model_version})
                      </span>
                    )}
                    {ev.operator_id && (
                      <span className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                        by <strong>{ev.operator_id}</strong>
                      </span>
                    )}
                  </div>
                  {ev.reason && (
                    <div className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                      {ev.reason}
                    </div>
                  )}
                </div>
                <div className="mono text-[11px] flex-shrink-0" style={{ color: "var(--text-muted)" }}>
                  {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : "—"}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/40 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-md rounded-xl p-6 space-y-4 shadow-2xl bg-white"
            style={{ border: "1px solid var(--border)" }}
          >
            <h4 className="text-[16px] font-semibold text-[#122620]">
              {confirmType === "activate"
                ? `Activate model v${selectedModel}?`
                : confirmType === "rollback"
                ? "Roll back active model?"
                : "Emergency retire active model?"}
            </h4>
            <p className="text-[13px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {confirmType === "activate"
                ? "This validates model integrity (SHA-256) and atomically swaps the active classifier across all running instances."
                : confirmType === "rollback"
                ? "This restores the most recently retired compatible model version."
                : "Immediately retires the active model and automatically falls back to the latest verified compatible model. If none exists, system lockdown is activated."}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowConfirm(false)} className="btn-ghost">
                Cancel
              </button>
              <button
                onClick={handleConfirm}
                disabled={busy}
                className={confirmType === "retire" ? "btn-danger" : "btn-primary"}
              >
                {busy ? "Applying…" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
