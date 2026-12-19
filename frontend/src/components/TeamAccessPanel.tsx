import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { RefreshCw, ShieldCheck, UserCheck, UserX, AlertCircle, CheckCircle2 } from "lucide-react";
import { getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";

interface ManagedOperator {
  id: string;
  username: string;
  full_name?: string | null;
  email?: string | null;
  department?: string | null;
  phone?: string | null;
  role: "admin" | "placement_officer" | "security_analyst" | "faculty" | "student";
  is_active: boolean;
  created_at: string | null;
}

const ROLE_META: Record<
  ManagedOperator["role"],
  { label: string; clientType: string; bg: string; color: string; border: string }
> = {
  admin: {
    label: "Administrator",
    clientType: "IT & Campus Security",
    bg: "#E3F2EE",
    color: "#0F6B5B",
    border: "#B7DEC9",
  },
  placement_officer: {
    label: "Placement Officer",
    clientType: "Training & Placement Cell",
    bg: "#FDF2DF",
    color: "#8A4F07",
    border: "#EBD0A2",
  },
  security_analyst: {
    label: "Security Analyst",
    clientType: "AI Safety & Operations",
    bg: "#ECEAF8",
    color: "#433878",
    border: "#D3CEE9",
  },
  faculty: {
    label: "Faculty",
    clientType: "Academic Staff",
    bg: "#EBF1F6",
    color: "#1F4E79",
    border: "#C4D6E6",
  },
  student: {
    label: "Student",
    clientType: "Campus Learner",
    bg: "#F1ECE3",
    color: "#3E524C",
    border: "#DDD6C8",
  },
};

export function TeamAccessPanel() {
  const { operator: currentOperator, hasPermission } = useAuth();
  const canManage = hasPermission("operators:manage");

  const [operators, setOperators] = useState<ManagedOperator[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const loadOperators = useCallback(async () => {
    if (!canManage) return;
    setLoading(true);
    try {
      const res = await axios.get<ManagedOperator[]>(getApiUrl("/api/v1/operator/list"));
      setOperators(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setBanner({
        type: "error",
        text: typeof detail === "string" ? detail : "Unable to load accounts.",
      });
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    loadOperators();
  }, [loadOperators]);

  if (!canManage) return null;

  const handleRoleChange = async (target: ManagedOperator, newRole: ManagedOperator["role"]) => {
    if (target.role === newRole) return;
    setBusyId(target.id);
    setBanner(null);
    try {
      await axios.patch(getApiUrl(`/api/v1/operator/${target.id}/role`), { role: newRole });
      setOperators((prev) =>
        prev.map((op) => (op.id === target.id ? { ...op, role: newRole } : op))
      );
      setBanner({
        type: "success",
        text: `Updated "${target.username}" to ${ROLE_META[newRole].label}.`,
      });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setBanner({
        type: "error",
        text: typeof detail === "string" ? detail : "Could not update role.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusToggle = async (target: ManagedOperator) => {
    const nextActive = !target.is_active;
    setBusyId(target.id);
    setBanner(null);
    try {
      await axios.patch(getApiUrl(`/api/v1/operator/${target.id}/status`), {
        is_active: nextActive,
      });
      setOperators((prev) =>
        prev.map((op) => (op.id === target.id ? { ...op, is_active: nextActive } : op))
      );
      setBanner({
        type: "success",
        text: nextActive
          ? `Reactivated "${target.username}".`
          : `Deactivated "${target.username}" and revoked active sessions.`,
      });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setBanner({
        type: "error",
        text: typeof detail === "string" ? detail : "Could not update account status.",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="glass-panel rounded-xl overflow-hidden">
      <div
        className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{ borderBottom: "1px solid var(--border)" }}
      >
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4.5 h-4.5 text-[#0F6B5B] mt-0.5 flex-shrink-0" />
          <div>
            <h2 className="text-[15px] font-semibold text-[#122620]">Team & Role Access</h2>
            <p className="text-[12px] mt-0.5" style={{ color: "var(--text-muted)" }}>
              Assign least-privilege roles or revoke account sessions in real time
            </p>
          </div>
        </div>

        <button
          onClick={loadOperators}
          disabled={loading}
          className="btn-ghost py-1.5 px-3 text-[12px] self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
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
          {banner.type === "error" ? (
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)", background: "#FAF8F4" }}
            >
              <th className="px-5 py-3">User</th>
              <th className="px-5 py-3">Client Type</th>
              <th className="px-5 py-3">Role</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Session Access</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: "var(--border)" }}>
            {loading && operators.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
                  Loading accounts…
                </td>
              </tr>
            ) : operators.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
                  No accounts found.
                </td>
              </tr>
            ) : (
              operators.map((op) => {
                const isSelf = op.id === currentOperator?.id;
                const isBusy = busyId === op.id;
                const meta = ROLE_META[op.role] ?? ROLE_META.student;

                return (
                  <tr key={op.id} className="hover:bg-[#FAF8F4] transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-7 h-7 rounded-md flex items-center justify-center text-[11px] font-bold flex-shrink-0"
                          style={{ background: "#122620", color: "#F4F1EA" }}
                        >
                          {op.username[0]?.toUpperCase() ?? "U"}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#122620] flex items-center gap-1.5">
                            <span className="truncate">{op.full_name || op.username}</span>
                            {isSelf && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E3F2EE] text-[#0F6B5B]">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
                            {op.email || `@${op.username}`}
                            {op.department ? ` · ${op.department}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-3.5 text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
                      {meta.clientType}
                    </td>

                    <td className="px-5 py-3.5">
                      <select
                        value={op.role}
                        disabled={isBusy || isSelf}
                        onChange={(e) => handleRoleChange(op, e.target.value as ManagedOperator["role"])}
                        aria-label={`Role for ${op.username}`}
                        className="rounded-md px-2.5 py-1 text-[12px] font-semibold outline-none disabled:opacity-60 cursor-pointer"
                        style={{
                          background: meta.bg,
                          color: meta.color,
                          border: `1px solid ${meta.border}`,
                        }}
                      >
                        <option value="student">Student</option>
                        <option value="faculty">Faculty</option>
                        <option value="security_analyst">Security Analyst</option>
                        <option value="placement_officer">Placement Officer</option>
                        <option value="admin">Administrator</option>
                      </select>
                    </td>

                    <td className="px-5 py-3.5">
                      <span
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{
                          background: op.is_active ? "#E3F4ED" : "#FBEAEA",
                          color: op.is_active ? "#0B5D40" : "#962626",
                        }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ background: op.is_active ? "#0F6B5B" : "#962626" }}
                        />
                        {op.is_active ? "Active" : "Suspended"}
                      </span>
                    </td>

                    <td className="px-5 py-3.5 text-right">
                      <button
                        disabled={isBusy || isSelf}
                        onClick={() => handleStatusToggle(op)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors disabled:opacity-40"
                        style={{
                          background: op.is_active ? "#FFFFFF" : "#E3F4ED",
                          color: op.is_active ? "#962626" : "#0B5D40",
                          border: `1px solid ${op.is_active ? "#EBC2C2" : "#B7DEC9"}`,
                        }}
                        title={isSelf ? "You cannot deactivate your own active admin account" : undefined}
                      >
                        {op.is_active ? (
                          <>
                            <UserX className="w-3.5 h-3.5" />
                            <span>Deactivate</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Reactivate</span>
                          </>
                        )}
                      </button>
                    </td>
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
