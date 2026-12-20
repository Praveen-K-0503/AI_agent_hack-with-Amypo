import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { useModels } from "../hooks/useModels";
import { useAuth } from "../context/AuthContext";
import { getApiUrl } from "../config";
import { CheckCircle2, AlertTriangle, X, Copy } from "lucide-react";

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
  checksum_valid: boolean;
}

const fmtPct = (v?: number) => (typeof v === "number" ? `${(v * 100).toFixed(1)}%` : "—");

export function ModelGovernance() {
  const { models, health, loading, error, refresh, activateModel, rollbackModel } = useModels();
  const { operator } = useAuth();
  const isAdmin = operator?.role === "admin";

  const [auditEvents, setAuditEvents] = useState<ModelAuditEventItem[]>([]);
  const [verifyMap, setVerifyMap] = useState<Record<string, VerifyResult>>({});
  const [verifyingVersion, setVerifyingVersion] = useState<string | null>(null);

  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmType, setConfirmType] = useState<"activate" | "rollback" | "retire">("activate");
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAuditEvents = useCallback(async () => {
    try {
      const res = await axios.get<ModelAuditEventItem[]>(getApiUrl("/api/v1/models/audit-events?limit=20"));
      setAuditEvents(Array.isArray(res.data) ? res.data : []);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    loadAuditEvents();
  }, [loadAuditEvents]);

  const syncAll = async () => {
    setLocalError(null);
    await Promise.all([refresh(), loadAuditEvents()]);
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
        setNotice(res?.message || `Activated v${selectedModel}.`);
      } else if (confirmType === "rollback") {
        const res = await rollbackModel();
        setNotice(res?.message || "Rollback complete.");
      } else {
        const res = await axios.post(getApiUrl("/api/v1/models/emergency-retire"));
        setNotice(res.data?.message || "Model retired.");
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
          ? `v${version} verified (${res.data.file_size_kb} KB, checksum match).`
          : `v${version} failed integrity check.`
      );
      await loadAuditEvents();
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
      setNotice("SHA-256 checksum copied.");
    } catch {
      // ignore
    }
  };

  if (loading && models.length === 0) {
    return <div className="py-16 text-center text-[13px] text-[#6B7C76]">Loading models…</div>;
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6" style={{ borderBottom: "1px solid var(--border)" }}>
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#122620]">Models</h1>
          <p className="text-[13.5px] mt-1" style={{ color: "var(--text-muted)" }}>
            Risk classifier versions, integrity checks, and rollbacks.
          </p>
        </div>

        <div className="flex items-center gap-4 text-[13px]">
          <button onClick={syncAll} className="font-medium text-[#5E706A] hover:text-[#122620]">
            Refresh
          </button>
          <button
            onClick={() => openConfirm("rollback")}
            disabled={!isAdmin}
            className="font-medium text-[#122620] hover:text-[#0F6B5B] disabled:opacity-40"
          >
            Rollback
          </button>
          <button
            onClick={() => openConfirm("retire")}
            disabled={!isAdmin || !activeModelObj}
            className="font-medium text-[#962626] hover:underline disabled:opacity-40"
          >
            Emergency retire
          </button>
        </div>
      </header>

      {/* Banners */}
      {(error || localError) && (
        <div className="px-4 py-2.5 rounded-lg text-[13px] flex items-center justify-between bg-[#FBEAEA] text-[#8F2424]">
          <span className="inline-flex items-center gap-2"><AlertTriangle className="w-4 h-4" />{error || localError}</span>
          <button onClick={() => setLocalError(null)}><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="px-4 py-2.5 rounded-lg text-[13px] flex items-center justify-between bg-[#E6F3EE] text-[#0E5B42]">
          <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{notice}</span>
          <button onClick={() => setNotice(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Open Hairline Figures */}
      <div
        className="stagger-1 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x"
        style={{ borderBottom: "1px solid var(--border)", borderColor: "var(--border)" }}
      >
        <div className="pb-6 pt-2 lg:pr-8" style={{ borderColor: "var(--border)" }}>
          <div className="text-[12px] text-[#6B7C76]">Active version</div>
          <div className="text-[30px] font-semibold tracking-[-0.03em] mono text-[#122620] mt-1">
            v{health?.active_model || "—"}
          </div>
          <div className="text-[12px] text-[#6B7C76] mt-0.5">
            {health?.checksum_valid ? "Checksum valid" : "Unverified"} · {health?.artifact_loaded ? "Loaded" : "Missing"}
          </div>
        </div>

        <div className="pb-6 pt-2 pl-6 lg:px-8" style={{ borderColor: "var(--border)" }}>
          <div className="text-[12px] text-[#6B7C76]">Drift (PSI)</div>
          <div className="text-[30px] font-semibold tracking-[-0.03em] tabular-nums text-[#122620] mt-1">
            {health ? Number(health.drift_score ?? 0).toFixed(3) : "—"}
          </div>
          <div className="text-[12px] mt-0.5" style={{ color: health?.drift_status === "critical" ? "#962626" : health?.drift_status === "warning" ? "#8A4F07" : "#0E5B42" }}>
            {health?.drift_status || "normal"} (warn 0.10 · crit 0.25)
          </div>
        </div>

        <div className="pb-6 pt-2 lg:px-8" style={{ borderColor: "var(--border)" }}>
          <div className="text-[12px] text-[#6B7C76]">Accuracy / F1</div>
          <div className="text-[30px] font-semibold tracking-[-0.03em] tabular-nums text-[#122620] mt-1">
            {fmtPct(activeModelObj?.metrics?.accuracy)}
          </div>
          <div className="text-[12px] text-[#6B7C76] mt-0.5">
            F1 {fmtPct(activeModelObj?.metrics?.f1)}
          </div>
        </div>

        <div className="pb-6 pt-2 pl-6 lg:pl-8" style={{ borderColor: "var(--border)" }}>
          <div className="text-[12px] text-[#6B7C76]">Error rates</div>
          <div className="text-[30px] font-semibold tracking-[-0.03em] tabular-nums text-[#122620] mt-1">
            {fmtPct(activeModelObj?.metrics?.false_allow_rate)}
          </div>
          <div className="text-[12px] text-[#6B7C76] mt-0.5">
            False allow · {fmtPct(activeModelObj?.metrics?.false_block_rate)} false block
          </div>
        </div>
      </div>

      {/* Versions Table */}
      <section className="stagger-2 space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[15px] font-semibold text-[#122620]">Versions</h2>
          <span className="text-[12px] text-[#6B7C76]">{models.length} registered</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="text-[11.5px] font-medium text-[#6B7C76]" style={{ borderBottom: "1px solid var(--border)" }}>
                <th className="py-2.5 pr-4 font-medium">Version</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Dataset</th>
                <th className="py-2.5 px-4 font-medium">Metrics</th>
                <th className="py-2.5 px-4 font-medium">SHA-256</th>
                <th className="py-2.5 px-4 font-medium">Activated</th>
                <th className="py-2.5 pl-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "#EAE4D9" }}>
              {models.map((m) => {
                const verCheck = verifyMap[m.model_version];
                return (
                  <tr key={m.id} className="row-interactive">
                    <td className="py-3.5 pr-4 mono font-medium text-[#122620]">v{m.model_version}</td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-[12.5px] capitalize">
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ background: m.status === "active" ? "#0F6B5B" : m.status === "candidate" ? "#B4690E" : "#9AA7A2" }}
                        />
                        {m.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 mono text-[12px] text-[#5E706A]">
                      v{m.feature_schema_version} · {m.dataset_version}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums text-[#3E524C]">
                      {fmtPct(m.metrics?.accuracy)} · {fmtPct(m.metrics?.f1)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 mono text-[11.5px] text-[#6B7C76]">
                        {m.sha256 ? `${m.sha256.slice(0, 12)}…` : "—"}
                        {m.sha256 && (
                          <button onClick={() => copyHash(m.sha256)} className="hover:text-[#122620]" title="Copy checksum">
                            <Copy className="w-3 h-3" />
                          </button>
                        )}
                        {verCheck && (
                          <span className="font-sans text-[11.5px] font-medium" style={{ color: verCheck.checksum_valid ? "#0E5B42" : "#962626" }}>
                            {verCheck.checksum_valid ? "Verified" : "Mismatch"}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[12px] text-[#6B7C76]">
                      {m.activated_at ? new Date(m.activated_at).toLocaleDateString() : "—"}
                    </td>
                    <td className="py-3.5 pl-4 text-right whitespace-nowrap space-x-3 text-[12.5px]">
                      <button
                        disabled={!isAdmin || verifyingVersion === m.model_version}
                        onClick={() => handleVerifyIntegrity(m.model_version)}
                        className="font-medium text-[#5E706A] hover:text-[#122620] disabled:opacity-40"
                      >
                        {verifyingVersion === m.model_version ? "Checking…" : "Verify"}
                      </button>
                      {m.status !== "active" && (
                        <button
                          disabled={!isAdmin}
                          onClick={() => openConfirm("activate", m.model_version)}
                          className="font-medium text-[#0F6B5B] hover:underline disabled:opacity-40"
                        >
                          Activate
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {models.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#7A8C86]">No models registered yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audit History */}
      <section className="stagger-3 space-y-3 pt-2">
        <h2 className="text-[15px] font-semibold text-[#122620]">History</h2>
        {auditEvents.length === 0 ? (
          <p className="text-[13px] text-[#7A8C86] py-4">No events logged yet.</p>
        ) : (
          <div className="divide-y" style={{ borderTop: "1px solid var(--border)", borderBottom: "1px solid var(--border)", borderColor: "#EAE4D9" }}>
            {auditEvents.map((ev) => (
              <div key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]">
                <div>
                  <span className="font-medium text-[#122620] capitalize">{ev.event_type.replace(/_/g, " ")}</span>
                  <span className="mono text-[12px] text-[#5E706A] ml-2">v{ev.model_version}</span>
                  {ev.operator_id && <span className="text-[#6B7C76]"> · {ev.operator_id}</span>}
                  {ev.reason && <span className="text-[#6B7C76]"> — {ev.reason}</span>}
                </div>
                <span className="text-[12px] text-[#7A8C86] tabular-nums whitespace-nowrap">
                  {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : "—"}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Confirm Modal */}
      {showConfirm && (
        <div className="modal-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/35 backdrop-blur-xs p-4">
          <div className="modal-panel-enter w-full max-w-md rounded-xl p-6 space-y-4 shadow-xl bg-white" style={{ border: "1px solid var(--border)" }}>
            <h4 className="text-[16px] font-semibold text-[#122620]">
              {confirmType === "activate"
                ? `Activate v${selectedModel}?`
                : confirmType === "rollback"
                ? "Roll back active model?"
                : "Retire active model?"}
            </h4>
            <p className="text-[13px] text-[#5E706A] leading-relaxed">
              {confirmType === "activate"
                ? "Verifies the SHA-256 checksum and swaps the active classifier immediately."
                : confirmType === "rollback"
                ? "Restores the previously active compatible model version."
                : "Retires the active model and falls back to the latest verified model, or enables lockdown if none exists."}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setShowConfirm(false)} className="btn-ghost">Cancel</button>
              <button onClick={handleConfirm} disabled={busy} className={confirmType === "retire" ? "btn-danger" : "btn-primary"}>
                {busy ? "Applying…" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
