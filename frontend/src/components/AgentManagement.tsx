import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { CheckCircle2, Copy, Check, X } from "lucide-react";
import { getApiUrl } from "../config";
import { SkeletonCard } from "./ui/PortalPrimitives";

interface AgentInfo {
  id: string;
  name: string;
  role: string;
  is_active: boolean;
  created_at: string;
  active_credential_id: string | null;
}

const VALID_ROLES = [
  { value: "ResearchAgent", label: "ResearchAgent", hint: "Read & low-risk lookups" },
  { value: "DeveloperAgent", label: "DeveloperAgent", hint: "Files & medium-risk tools" },
  { value: "OperationsAgent", label: "OperationsAgent", hint: "Elevated ops with review" },
];

export function AgentManagement() {
  const { token, operator } = useAuth();
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [newKey, setNewKey] = useState<{ agent_id: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const [showRegister, setShowRegister] = useState(false);
  const [regId, setRegId] = useState("");
  const [regName, setRegName] = useState("");
  const [regRole, setRegRole] = useState("ResearchAgent");
  const [regLoading, setRegLoading] = useState(false);

  const fetchAgents = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(getApiUrl("/api/v1/agents/"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || "Unable to load agents.");
      }
      setAgents(await res.json());
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token && operator?.role === "admin") {
      fetchAgents();
    } else {
      setLoading(false);
    }
  }, [token, operator, fetchAgents]);

  const handleToggleStatus = async (agentId: string, currentStatus: boolean) => {
    setError("");
    setNotice("");
    try {
      const res = await fetch(getApiUrl(`/api/v1/agents/${agentId}/status`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ is_active: !currentStatus }),
      });
      if (!res.ok) throw new Error("Failed to update agent status.");
      setNotice(`${agentId} ${!currentStatus ? "enabled" : "disabled"}.`);
      await fetchAgents();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRotateKey = async (agentId: string) => {
    setError("");
    setNotice("");
    try {
      const res = await fetch(getApiUrl(`/api/v1/agents/${agentId}/rotate-key`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to rotate API key.");
      const data = await res.json();
      setNewKey({ agent_id: agentId, key: data.api_key });
      setCopied(false);
      await fetchAgents();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setRegLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/agents/register"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ agent_id: regId.trim(), name: regName.trim(), role: regRole }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || "Registration failed.");
      }
      const data = await res.json();
      setNewKey({ agent_id: data.agent_id || regId.trim(), key: data.api_key });
      setCopied(false);
      setRegId("");
      setRegName("");
      setShowRegister(false);
      await fetchAgents();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRegLoading(false);
    }
  };

  const copyKey = async () => {
    if (!newKey) return;
    try {
      await navigator.clipboard.writeText(newKey.key);
      setCopied(true);
    } catch {
      // ignore
    }
  };

  const activeCount = agents.filter((a) => a.is_active).length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6" style={{ borderBottom: "1px solid var(--border)" }}>
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#122620]">Agents</h1>
          <p className="text-[13.5px] mt-1" style={{ color: "var(--text-muted)" }}>
            {agents.length} registered · {activeCount} active.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button onClick={fetchAgents} className="text-[13px] font-medium text-[#5E706A] hover:text-[#122620]">
            Refresh
          </button>
          <button onClick={() => setShowRegister(true)} className="btn-primary h-9 px-4 text-[13px]">
            Register agent
          </button>
        </div>
      </header>

      {error && (
        <div className="px-4 py-2.5 rounded-lg text-[13px] flex items-center justify-between bg-[#FBEAEA] text-[#8F2424]">
          <span>{error}</span>
          <button onClick={() => setError("")}><X className="w-4 h-4" /></button>
        </div>
      )}

      {notice && (
        <div className="px-4 py-2.5 rounded-lg text-[13px] flex items-center justify-between bg-[#E6F3EE] text-[#0E5B42]">
          <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{notice}</span>
          <button onClick={() => setNotice("")}><X className="w-4 h-4" /></button>
        </div>
      )}

      {newKey && (
        <div className="rounded-lg p-4 space-y-2.5 bg-[#E6F3EE]" style={{ border: "1px solid #B7DEC9" }}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[13.5px] font-semibold text-[#0E5B42]">API key issued for {newKey.agent_id}</h3>
              <p className="text-[12px] text-[#225C47]">Copy it now — it won't be shown again.</p>
            </div>
            <button onClick={() => setNewKey(null)} className="text-[#0E5B42]"><X className="w-4 h-4" /></button>
          </div>
          <div className="flex items-center gap-2 p-2.5 rounded-md bg-white" style={{ border: "1px solid #B7DEC9" }}>
            <code className="mono text-[12px] text-[#122620] break-all flex-1 select-all">{newKey.key}</code>
            <button onClick={copyKey} className="btn-ghost py-1 px-2.5 text-[12px]">
              {copied ? <Check className="w-3.5 h-3.5 text-[#0F6B5B]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Clean Editorial Table */}
      <div className="stagger-1 overflow-x-auto">
        {loading ? (
          <div className="py-4 space-y-3">
            <SkeletonCard rows={3} />
            <SkeletonCard rows={2} />
          </div>
        ) : agents.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-[14px] font-medium text-[#122620]">No agents registered</p>
            <button onClick={() => setShowRegister(true)} className="btn-primary">Register agent</button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="text-[11.5px] font-medium text-[#6B7C76]" style={{ borderBottom: "1px solid var(--border)" }}>
                <th className="py-2.5 pr-4 font-medium">Agent</th>
                <th className="py-2.5 px-4 font-medium">Role</th>
                <th className="py-2.5 px-4 font-medium">Key ID</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 pl-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "#EAE4D9" }}>
              {agents.map((agent) => (
                <tr key={agent.id} className="row-interactive">
                  <td className="py-3.5 pr-4">
                    <div className="font-medium text-[#122620]">{agent.name}</div>
                    <div className="mono text-[11.5px] text-[#6B7C76]">{agent.id}</div>
                  </td>
                  <td className="py-3.5 px-4 text-[#3E524C]">{agent.role}</td>
                  <td className="py-3.5 px-4 mono text-[12px] text-[#6B7C76]">
                    {agent.active_credential_id ? agent.active_credential_id.slice(0, 12) : "—"}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px]" style={{ color: agent.is_active ? "#122620" : "#962626" }}>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: agent.is_active ? "#0F6B5B" : "#B43434" }} />
                      {agent.is_active ? "Active" : "Disabled"}
                    </span>
                  </td>
                  <td className="py-3.5 pl-4 text-right whitespace-nowrap space-x-3 text-[12.5px]">
                    <button onClick={() => handleRotateKey(agent.id)} className="font-medium text-[#5E706A] hover:text-[#122620]">
                      Rotate key
                    </button>
                    <button
                      onClick={() => handleToggleStatus(agent.id, agent.is_active)}
                      className="font-medium hover:underline"
                      style={{ color: agent.is_active ? "#962626" : "#0F6B5B" }}
                    >
                      {agent.is_active ? "Disable" : "Enable"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Register Modal */}
      {showRegister && (
        <div className="modal-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/35 backdrop-blur-xs p-4">
          <div className="modal-panel-enter w-full max-w-md rounded-xl p-6 space-y-5 shadow-xl bg-white" style={{ border: "1px solid var(--border)" }}>
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#122620]">Register agent</h3>
              <button onClick={() => setShowRegister(false)} className="text-[#5E706A] hover:text-[#122620]"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="block text-[12px] font-medium mb-1 text-[#5E706A]">Agent ID</label>
                <input type="text" required value={regId} onChange={(e) => setRegId(e.target.value)} placeholder="e.g. placement-bot" className="input-field h-10" />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1 text-[#5E706A]">Display name</label>
                <input type="text" required value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="Placement Assistant Bot" className="input-field h-10" />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1 text-[#5E706A]">Role</label>
                <select value={regRole} onChange={(e) => setRegRole(e.target.value)} className="input-field h-10">
                  {VALID_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label} — {r.hint}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowRegister(false)} className="btn-ghost">Cancel</button>
                <button type="submit" disabled={regLoading} className="btn-primary">{regLoading ? "Creating…" : "Create agent"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
