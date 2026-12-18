import { useState } from "react";
import { useModels } from "../hooks/useModels";
import { useAuth } from "../context/AuthContext";
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Cpu,
  Shield,
  Lock,
  RotateCcw,
  X,
} from "lucide-react";

const fmtPct = (v?: number) =>
  typeof v === "number" ? `${(v * 100).toFixed(1)}%` : "—";

export function ModelGovernance() {
  const { models, health, loading, error, refresh, activateModel, rollbackModel } =
    useModels();
  const { operator } = useAuth();
  const isAdmin = operator?.role === "admin";

  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmType, setConfirmType] = useState<"activate" | "rollback">("activate");
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeModelObj = models.find((m) => m.status === "active");

  const openConfirm = (type: "activate" | "rollback", version?: string) => {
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
      } else {
        const res = await rollbackModel();
        setNotice(res?.message || "Rollback completed.");
      }
    } catch (err: any) {
      setLocalError(err?.message || "Operation failed.");
    } finally {
      setBusy(false);
      setShowConfirm(false);
    }
  };

  if (loading && models.length === 0) {
    return (
      <div className="py-6 space-y-4">
        <div className="skeleton h-10 w-64" />
        <div className="grid md:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="skeleton h-44 rounded-xl" />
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
            Model Registry
          </h1>
          <p className="text-[13.5px] mt-1" style={{ color: "var(--text-secondary)" }}>
            Monitor active classifier health, feature drift (PSI), checksum integrity, and rollbacks.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={() => refresh()} className="btn-ghost">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync</span>
          </button>
          <button
            onClick={() => openConfirm("rollback")}
            disabled={!isAdmin}
            title={isAdmin ? "Roll back to previous compatible model" : "Admin required"}
            className="btn-danger disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isAdmin ? <RotateCcw className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>Rollback</span>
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
                <span style={{ color: "var(--text-muted)" }}>SHA-256 check</span>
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
                Warning at 0.10 · Critical at 0.25 compared to baseline input distribution.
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
                <th className="px-5 py-3">Schema</th>
                <th className="px-5 py-3">Dataset</th>
                <th className="px-5 py-3">Acc / F1 / False Allow</th>
                <th className="px-5 py-3">Activated</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
              {models.map((m) => (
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
                  <td className="px-5 py-3.5 mono" style={{ color: "var(--text-secondary)" }}>
                    v{m.feature_schema_version}
                  </td>
                  <td className="px-5 py-3.5 mono" style={{ color: "var(--text-secondary)" }}>
                    {m.dataset_version}
                  </td>
                  <td className="px-5 py-3.5 mono" style={{ color: "var(--text-secondary)" }}>
                    {fmtPct(m.metrics?.accuracy)} · {fmtPct(m.metrics?.f1)} ·{" "}
                    {fmtPct(m.metrics?.false_allow_rate)}
                  </td>
                  <td className="px-5 py-3.5 mono" style={{ color: "var(--text-muted)" }}>
                    {m.activated_at ? new Date(m.activated_at).toLocaleString() : "—"}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {m.status === "active" ? (
                      <span className="text-[11.5px] font-semibold text-[#0B5D40]">Active</span>
                    ) : (
                      <button
                        disabled={!isAdmin}
                        onClick={() => openConfirm("activate", m.model_version)}
                        className="btn-ghost py-1 px-2.5 text-[11.5px] disabled:opacity-40"
                      >
                        Activate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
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
                : "Roll back active model?"}
            </h4>
            <p className="text-[13px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {confirmType === "activate"
                ? "This validates the SHA-256 checksum and atomically hot-swaps the active classifier across all running instances."
                : "This restores the most recently retired compatible model version."}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowConfirm(false)} className="btn-ghost">
                Cancel
              </button>
              <button onClick={handleConfirm} disabled={busy} className="btn-primary">
                {busy ? "Applying…" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
