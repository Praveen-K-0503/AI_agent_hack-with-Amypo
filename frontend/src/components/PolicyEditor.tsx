import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { Plus, RefreshCw, Shield, Trash2, AlertCircle, CheckCircle2 } from "lucide-react";
import { getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";

interface CustomPolicy {
  id: string;
  agent_id: string | null;
  rule_name: string;
  rules_json: {
    action_pattern?: string;
    decision?: "allow" | "require_human_approval" | "block";
    risk_level?: "low" | "medium" | "high";
    enabled?: boolean;
    notes?: string;
  };
}

export function PolicyEditor() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("agents:manage");

  const [rules, setRules] = useState<CustomPolicy[]>([]);
  const [yamlRoles, setYamlRoles] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Create form state
  const [ruleName, setRuleName] = useState("");
  const [agentId, setAgentId] = useState("");
  const [actionPattern, setActionPattern] = useState("");
  const [decision, setDecision] = useState<"allow" | "require_human_approval" | "block">("require_human_approval");
  const [riskLevel, setRiskLevel] = useState<"low" | "medium" | "high">("medium");
  const [notes, setNotes] = useState("");

  const loadPolicies = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(getApiUrl("/api/v1/policies/"));
      setRules(Array.isArray(res.data?.custom_rules) ? res.data.custom_rules : []);
      const baseline = res.data?.yaml_baseline || {};
      const rolesObj = baseline.roles || baseline.policies || {};
      setYamlRoles(Object.keys(rolesObj));
    } catch {
      setRules([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPolicies();
  }, [loadPolicies]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSaving(true);
    try {
      await axios.post(getApiUrl("/api/v1/policies/"), {
        rule_name: ruleName.trim(),
        agent_id: agentId.trim() || null,
        action_pattern: actionPattern.trim(),
        decision,
        risk_level: riskLevel,
        enabled: true,
        notes: notes.trim(),
      });
      setRuleName("");
      setAgentId("");
      setActionPattern("");
      setNotes("");
      setShowForm(false);
      setBanner({ type: "success", text: "Permission policy rule added." });
      await loadPolicies();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setBanner({ type: "error", text: typeof detail === "string" ? detail : "Unable to create policy rule." });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (rule: CustomPolicy) => {
    setBanner(null);
    try {
      const next = !(rule.rules_json.enabled ?? true);
      await axios.patch(getApiUrl(`/api/v1/policies/${rule.id}`), { enabled: next });
      setRules((prev) =>
        prev.map((r) =>
          r.id === rule.id ? { ...r, rules_json: { ...r.rules_json, enabled: next } } : r
        )
      );
    } catch {
      setBanner({ type: "error", text: "Unable to update policy state." });
    }
  };

  const handleDelete = async (id: string) => {
    setBanner(null);
    try {
      await axios.delete(getApiUrl(`/api/v1/policies/${id}`));
      setRules((prev) => prev.filter((r) => r.id !== id));
      setBanner({ type: "success", text: "Policy rule removed." });
    } catch {
      setBanner({ type: "error", text: "Unable to delete policy rule." });
    }
  };

  return (
    <div className="glass-panel rounded-xl overflow-hidden">
      <div
        className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{ borderBottom: "1px solid var(--border)" }}
      >
        <div className="flex items-start gap-2.5">
          <Shield className="w-4.5 h-4.5 text-[#0F6B5B] mt-0.5 flex-shrink-0" />
          <div>
            <h2 className="text-[15px] font-semibold text-[#122620]">Permission Policies</h2>
            <p className="text-[12px] mt-0.5" style={{ color: "var(--text-muted)" }}>
              Configurable rules governing autonomous agent actions
              {yamlRoles.length > 0 ? ` · ${yamlRoles.length} baseline role profiles active` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={loadPolicies} disabled={loading} className="btn-ghost py-1.5 px-3 text-[12px]">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          {canManage && (
            <button onClick={() => setShowForm((v) => !v)} className="btn-primary py-1.5 px-3 text-[12px]">
              <Plus className="w-3.5 h-3.5" />
              <span>{showForm ? "Cancel" : "Add rule"}</span>
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className="px-5 py-2.5 text-[12.5px] font-medium flex items-center gap-2"
          style={{
            background: banner.type === "error" ? "#FBEAEA" : "#E3F4ED",
            color: banner.type === "error" ? "#962626" : "#0B5D40",
            borderBottom: "1px solid var(--border)",
          }}
        >
          {banner.type === "error" ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{banner.text}</span>
        </div>
      )}

      {showForm && canManage && (
        <form
          onSubmit={handleCreate}
          className="px-5 py-4 space-y-3 bg-[#FAF8F4]"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Rule name"
              className="input-field h-9 text-[12.5px]"
            />
            <input
              required
              value={actionPattern}
              onChange={(e) => setActionPattern(e.target.value)}
              placeholder="Action name or pattern"
              className="input-field h-9 text-[12.5px]"
            />
            <input
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              placeholder="Agent ID (blank = global)"
              className="input-field h-9 text-[12.5px]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={decision}
              onChange={(e) => setDecision(e.target.value as any)}
              className="input-field h-9 text-[12.5px]"
            >
              <option value="allow">Allow</option>
              <option value="require_human_approval">Require human review</option>
              <option value="block">Block</option>
            </select>
            <select
              value={riskLevel}
              onChange={(e) => setRiskLevel(e.target.value as any)}
              className="input-field h-9 text-[12.5px]"
            >
              <option value="low">Low risk</option>
              <option value="medium">Medium risk</option>
              <option value="high">High risk</option>
            </select>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Short rationale (optional)"
              className="input-field h-9 text-[12.5px]"
            />
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="btn-primary py-1.5 px-4 text-[12.5px]">
              {saving ? "Saving…" : "Save rule"}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)", background: "#FAF8F4" }}
            >
              <th className="px-5 py-3">Rule</th>
              <th className="px-5 py-3">Scope</th>
              <th className="px-5 py-3">Action</th>
              <th className="px-5 py-3">Decision</th>
              <th className="px-5 py-3">State</th>
              {canManage && <th className="px-5 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: "var(--border)" }}>
            {loading && rules.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
                  Loading policies…
                </td>
              </tr>
            ) : rules.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
                  No custom policy rules added yet. Baseline YAML policies are active.
                </td>
              </tr>
            ) : (
              rules.map((r) => {
                const dec = r.rules_json.decision || "require_human_approval";
                const enabled = r.rules_json.enabled ?? true;
                return (
                  <tr key={r.id} className="hover:bg-[#FAF8F4] transition-colors">
                    <td className="px-5 py-3">
                      <div className="text-[13px] font-semibold text-[#122620]">{r.rule_name}</div>
                      {r.rules_json.notes && (
                        <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{r.rules_json.notes}</div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-[12px] mono" style={{ color: "var(--text-secondary)" }}>
                      {r.agent_id || "global"}
                    </td>
                    <td className="px-5 py-3 text-[12px] mono text-[#122620]">
                      {r.rules_json.action_pattern || "—"}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{
                          background: dec === "block" ? "#FBEAEA" : dec === "allow" ? "#E3F4ED" : "#FDF2DF",
                          color: dec === "block" ? "#962626" : dec === "allow" ? "#0B5D40" : "#8A4F07",
                        }}
                      >
                        {dec.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <button
                        disabled={!canManage}
                        onClick={() => handleToggle(r)}
                        className="text-[11.5px] font-semibold disabled:opacity-60"
                        style={{ color: enabled ? "#0B5D40" : "#7A8A84" }}
                      >
                        {enabled ? "Active" : "Paused"}
                      </button>
                    </td>
                    {canManage && (
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => handleDelete(r.id)}
                          className="p-1.5 rounded-md text-[#962626] hover:bg-[#FBEAEA] transition-colors"
                          title="Delete rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
