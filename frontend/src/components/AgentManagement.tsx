import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import {
  Users,
  ShieldAlert,
  CheckCircle2,
  RotateCcw,
  Plus,
  Copy,
  Check,
  X,
  Power,
  RefreshCw,
} from "lucide-react";
import { getApiUrl } from "../config";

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

  // Register modal state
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
        throw new Error(d.detail || "Unable to load registered agents.");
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
      setNotice(`Agent "${agentId}" ${!currentStatus ? "enabled" : "disabled"}.`);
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
        body: JSON.stringify({
          agent_id: regId.trim(),
          name: regName.trim(),
          role: regRole,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Registration failed.");
      setNewKey({ agent_id: data.agent_id, key: data.api_key });
      setCopied(false);
      setShowRegister(false);
      setRegId("");
      setRegName("");
      setRegRole("ResearchAgent");
      await fetchAgents();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRegLoading(false);
    }
  };

  const copyKey = () => {
    if (!newKey) return;
    navigator.clipboard.writeText(newKey.key).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (operator?.role !== "admin") {
    return (
      <div
        className="rounded-xl p-12 text-center max-w-lg mx-auto mt-10"
        style={{ background: "var(--bg-surface)", border: "1px solid var(--border)" }}
      >
        <ShieldAlert className="w-8 h-8 mx-auto mb-3" style={{ color: "#B4690E" }} />
        <h2 className="text-lg font-semibold text-[#122620]">Administrator access required</h2>
        <p className="text-[13px] mt-1.5" style={{ color: "var(--text-secondary)" }}>
          Sign in with an admin account to register agents, toggle status, or rotate credentials.
        </p>
      </div>
    );
  }

  return (
    <div className="py-2 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#122620]">
            Agents &amp; Access
          </h1>
          <p className="text-[13.5px] mt-1" style={{ color: "var(--text-secondary)" }}>
            Manage registered service agents, assigned roles, and API credentials.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={fetchAgents} className="btn-ghost">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button onClick={() => setShowRegister(true)} className="btn-primary">
            <Plus className="w-4 h-4" />
            <span>Register agent</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div
          className="px-4 py-3 rounded-lg text-[13px] flex items-center justify-between gap-3"
          style={{
            background: "#FBEAEA",
            border: "1px solid #EBC2C2",
            color: "#962626",
          }}
        >
          <span>{error}</span>
          <button onClick={() => setError("")}><X className="w-4 h-4" /></button>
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
            <CheckCircle2 className="w-4 h-4" />
            {notice}
          </span>
          <button onClick={() => setNotice("")}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* One-time Key Display */}
      {newKey && (
        <div
          className="rounded-xl p-5 space-y-3"
          style={{
            background: "#E3F4ED",
            border: "1px solid #B7DEC9",
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold text-[#0B5D40] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                API key issued for {newKey.agent_id}
              </h3>
              <p className="text-[12.5px] mt-0.5 text-[#225C47]">
                Copy and store this key now. For security, it will not be shown again.
              </p>
            </div>
            <button
              onClick={() => setNewKey(null)}
              className="text-[#0B5D40] hover:text-[#122620]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            className="flex items-center gap-2 p-3 rounded-lg bg-white"
            style={{ border: "1px solid #B7DEC9" }}
          >
            <code className="mono text-[12px] text-[#122620] break-all flex-1 select-all">
              {newKey.key}
            </code>
            <button onClick={copyKey} className="btn-ghost py-1.5 px-3 text-[12px]">
              {copied ? <Check className="w-3.5 h-3.5 text-[#0F7A54]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Agent Grid */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="skeleton h-44 rounded-xl" />
          ))}
        </div>
      ) : agents.length === 0 ? (
        <div
          className="rounded-xl p-12 text-center"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border)" }}
        >
          <Users className="w-7 h-7 mx-auto mb-3 opacity-30" />
          <p className="text-[14px] font-medium text-[#122620]">No agents registered yet</p>
          <p className="text-[12.5px] mt-1 mb-4" style={{ color: "var(--text-muted)" }}>
            Register your first autonomous agent to issue an API key and enforce role policy.
          </p>
          <button onClick={() => setShowRegister(true)} className="btn-primary">
            <Plus className="w-4 h-4" />
            <span>Register agent</span>
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {agents.map((agent) => (
            <div
              key={agent.id}
              className="rounded-xl p-5 flex flex-col justify-between hover-card-glow"
              style={{ background: "var(--bg-surface)", border: "1px solid var(--border)" }}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-4">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold text-[#122620] truncate">
                      {agent.name}
                    </h3>
                    <p className="mono text-[11.5px] mt-0.5 truncate" style={{ color: "var(--text-muted)" }}>
                      {agent.id}
                    </p>
                  </div>
                  <span className={`badge ${agent.is_active ? "badge-allow" : "badge-block"}`}>
                    {agent.is_active ? "Active" : "Disabled"}
                  </span>
                </div>

                <div className="space-y-1.5 text-[12.5px]">
                  <div className="flex justify-between">
                    <span style={{ color: "var(--text-muted)" }}>Role</span>
                    <span className="text-[#122620] font-semibold">{agent.role}</span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: "var(--text-muted)" }}>Key ID</span>
                    <span className="mono text-[#3E524C]">
                      {agent.active_credential_id
                        ? agent.active_credential_id.slice(0, 10)
                        : "None"}
                    </span>
                  </div>
                </div>
              </div>

              <div
                className="flex items-center gap-2 mt-5 pt-4"
                style={{ borderTop: "1px solid var(--border)" }}
              >
                <button
                  onClick={() => handleToggleStatus(agent.id, agent.is_active)}
                  className={`flex-1 h-9 rounded-lg text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    agent.is_active ? "btn-danger" : "btn-accent"
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{agent.is_active ? "Disable" : "Enable"}</span>
                </button>
                <button
                  onClick={() => handleRotateKey(agent.id)}
                  className="flex-1 h-9 btn-ghost justify-center text-[12px]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Rotate key</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Register Modal */}
      {showRegister && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/40 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-md rounded-xl p-6 space-y-5 shadow-2xl bg-white"
            style={{ border: "1px solid var(--border)" }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#122620]">Register agent</h3>
              <button
                onClick={() => setShowRegister(false)}
                className="text-[#5E706A] hover:text-[#122620]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="block text-[12px] font-medium mb-1.5" style={{ color: "var(--text-secondary)" }}>
                  Agent ID
                </label>
                <input
                  type="text"
                  required
                  value={regId}
                  onChange={(e) => setRegId(e.target.value)}
                  placeholder="Enter unique agent ID"
                  className="input-field h-10"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium mb-1.5" style={{ color: "var(--text-secondary)" }}>
                  Display name
                </label>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Enter agent display name"
                  className="input-field h-10"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium mb-1.5" style={{ color: "var(--text-secondary)" }}>
                  Permission role
                </label>
                <select
                  value={regRole}
                  onChange={(e) => setRegRole(e.target.value)}
                  className="input-field h-10"
                >
                  {VALID_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label} — {r.hint}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRegister(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button type="submit" disabled={regLoading} className="btn-primary">
                  {regLoading ? "Registering…" : "Create & issue key"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
