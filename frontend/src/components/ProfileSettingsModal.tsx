import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  LogOut,
  ShieldCheck,
  Trash2,
  User,
  X,
} from "lucide-react";
import { getApiUrl } from "../config";
import { useAuth, type Operator } from "../context/AuthContext";

type SettingsTab = "profile" | "password" | "sessions" | "privacy";

interface SessionItem {
  id: string;
  ip_address: string;
  user_agent: string;
  created_at: string | null;
  expires_at: string | null;
  is_current: boolean;
}

interface ProfileSettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
}

export function ProfileSettingsModal({
  open,
  initialTab = "profile",
  onClose,
}: ProfileSettingsModalProps) {
  const { operator, token, setSession, permissions } = useAuth();
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  // Profile fields
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("");
  const [phone, setPhone] = useState("");

  // Password fields
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);

  // Sessions
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Shared UI state
  const [saving, setSaving] = useState(false);
  const [deletePwd, setDeletePwd] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setBanner(null);
    setFullName(operator?.full_name || "");
    setEmail(operator?.email || "");
    setDepartment(operator?.department || "");
    setPhone(operator?.phone || "");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowPwd(false);
  }, [open, initialTab, operator]);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const res = await axios.get<SessionItem[]>(getApiUrl("/api/v1/operator/sessions"));
      setSessions(Array.isArray(res.data) ? res.data : []);
    } catch {
      setSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && tab === "sessions") {
      loadSessions();
    }
  }, [open, tab, loadSessions]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !operator) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const cleanEmail = email.trim().toLowerCase();
    if (fullName.trim() && fullName.trim().length < 2) {
      setBanner({ type: "error", text: "Full name must be at least 2 characters." });
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setBanner({ type: "error", text: "Please enter a valid email address." });
      return;
    }
    setSaving(true);
    try {
      const res = await axios.patch<Operator>(getApiUrl("/api/v1/operator/me"), {
        full_name: fullName.trim(),
        email: cleanEmail,
        department: department.trim(),
        phone: phone.trim(),
      });
      if (token) {
        setSession(token, res.data);
      }
      setBanner({ type: "success", text: "Profile updated successfully." });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setBanner({ type: "error", text: typeof detail === "string" ? detail : "Unable to update profile." });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (!currentPassword) {
      setBanner({ type: "error", text: "Enter your current password." });
      return;
    }
    if (newPassword.length < 8) {
      setBanner({ type: "error", text: "New password must be at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setBanner({ type: "error", text: "New passwords do not match." });
      return;
    }
    if (newPassword === currentPassword) {
      setBanner({ type: "error", text: "New password must be different from your current password." });
      return;
    }
    setSaving(true);
    try {
      const res = await axios.post(getApiUrl("/api/v1/operator/change-password"), {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      const revoked = res.data?.revoked_other_sessions ?? 0;
      setBanner({
        type: "success",
        text:
          revoked > 0
            ? `Password updated and ${revoked} other active session(s) signed out.`
            : "Password updated successfully.",
      });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setBanner({ type: "error", text: typeof detail === "string" ? detail : "Unable to change password." });
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeOthers = async () => {
    setBanner(null);
    setSaving(true);
    try {
      const res = await axios.post(getApiUrl("/api/v1/operator/sessions/revoke-all"));
      const count = res.data?.revoked_sessions ?? 0;
      setBanner({
        type: "success",
        text: count > 0 ? `Signed out ${count} other session(s).` : "No other active sessions to revoke.",
      });
      await loadSessions();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setBanner({ type: "error", text: typeof detail === "string" ? detail : "Unable to revoke sessions." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#122620]/45 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Account settings"
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-white shadow-2xl overflow-hidden animate-scale-in"
        style={{ border: "1px solid var(--border)" }}
      >
        {/* Header */}
        <div
          className="px-6 py-4 flex items-center justify-between"
          style={{ borderBottom: "1px solid var(--border)", background: "#FAF8F4" }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0"
              style={{ background: "#122620", color: "#F4F1EA" }}
            >
              {(operator.full_name || operator.username)[0]?.toUpperCase() ?? "U"}
            </div>
            <div className="min-w-0">
              <h2 className="text-[15.5px] font-semibold text-[#122620] truncate">
                Account settings
              </h2>
              <p className="text-[12px] truncate" style={{ color: "var(--text-muted)" }}>
                @{operator.username} · {(operator.role || "student").replace(/_/g, " ")} · {permissions.length} permissions
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5A6C66] hover:bg-[#ECE7DC] transition-colors"
            aria-label="Close account settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Underline Tabs */}
        <div
          className="px-6 flex items-center gap-6 text-[13px] font-medium"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          {(
            [
              { id: "profile", label: "Profile", icon: User },
              { id: "password", label: "Password", icon: KeyRound },
              { id: "sessions", label: "Active sessions", icon: Laptop },
              { id: "privacy", label: "Privacy & data", icon: ShieldCheck },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setBanner(null);
                }}
                className="relative py-3 inline-flex items-center gap-1.5 transition-colors"
                style={{
                  color: active ? "#122620" : "#6A7A74",
                  fontWeight: active ? 600 : 500,
                }}
              >
                <Icon className="w-3.5 h-3.5" style={{ color: active ? "#0F6B5B" : "#8A9993" }} />
                <span>{t.label}</span>
                {active && (
                  <span
                    className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full"
                    style={{ background: "#0F6B5B" }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Feedback Banner */}
        {banner && (
          <div
            className="mx-6 mt-5 px-3.5 py-2.5 rounded-lg flex items-center gap-2 text-[12.5px] font-medium"
            style={{
              background: banner.type === "error" ? "#FBEAEA" : "#E3F4ED",
              border: `1px solid ${banner.type === "error" ? "#EBC2C2" : "#B7DEC9"}`,
              color: banner.type === "error" ? "#962626" : "#0B5D40",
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

        {/* Body */}
        <div className="p-6">
          {tab === "profile" && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prof-name" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                    Full name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="input-field h-10"
                  />
                </div>
                <div>
                  <label htmlFor="prof-email" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                    Email address
                  </label>
                  <input
                    id="prof-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@institution.edu"
                    className="input-field h-10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prof-dept" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                    Department
                  </label>
                  <input
                    id="prof-dept"
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Your department"
                    className="input-field h-10"
                  />
                </div>
                <div>
                  <label htmlFor="prof-phone" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                    Phone number
                  </label>
                  <input
                    id="prof-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone number"
                    className="input-field h-10"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 text-[13px]">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary px-5 py-2 text-[13px]">
                  {saving ? "Saving…" : "Save changes"}
                </button>
              </div>
            </form>
          )}

          {tab === "password" && (
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label htmlFor="pwd-current" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  Current password
                </label>
                <div className="relative">
                  <input
                    id="pwd-current"
                    type={showPwd ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    required
                    autoComplete="current-password"
                    className="input-field h-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7A8A84] hover:text-[#122620]"
                    tabIndex={-1}
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="pwd-new" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="pwd-new"
                      type={showPwd ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      className="input-field h-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 z-10 text-[#7A8A84] hover:text-[#122620]"
                      aria-label={showPwd ? "Hide password" : "Show password"}
                      tabIndex={-1}
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="pwd-confirm" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                    Confirm new password
                  </label>
                  <div className="relative">
                    <input
                      id="pwd-confirm"
                      type={showPwd ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm new password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      className="input-field h-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 z-10 text-[#7A8A84] hover:text-[#122620]"
                      aria-label={showPwd ? "Hide password" : "Show password"}
                      tabIndex={-1}
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <p className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                Updating your password automatically signs out all other active devices.
              </p>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 text-[13px]">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary px-5 py-2 text-[13px]">
                  {saving ? "Updating…" : "Update password"}
                </button>
              </div>
            </form>
          )}

          {tab === "sessions" && (
            <div className="space-y-4">
              {sessionsLoading ? (
                <div className="py-8 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
                  Loading active sessions…
                </div>
              ) : sessions.length === 0 ? (
                <div className="py-8 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
                  No active refresh sessions found.
                </div>
              ) : (
                <div className="divide-y rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)", borderColor: "var(--border)" }}>
                  {sessions.map((s) => (
                    <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-3 bg-white">
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-[#122620] flex items-center gap-2">
                          <span className="truncate">{s.user_agent.slice(0, 48)}</span>
                          {s.is_current && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#E3F4ED] text-[#0B5D40] flex-shrink-0">
                              Current
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                          IP {s.ip_address}
                          {s.created_at ? ` · Signed in ${new Date(s.created_at).toLocaleString()}` : ""}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={saving || sessions.length <= 1}
                  onClick={handleRevokeOthers}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold transition-colors disabled:opacity-40"
                  style={{
                    background: "#FFFFFF",
                    color: "#962626",
                    border: "1px solid #EBC2C2",
                  }}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out other devices</span>
                </button>
                <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 text-[13px]">
                  Done
                </button>
              </div>
            </div>
          )}

          {tab === "privacy" && (
            <div className="space-y-4">
              <div className="rounded-xl p-4 bg-[#FAF8F4] border border-[#E6E0D4] space-y-2">
                <div className="text-[13px] font-semibold text-[#122620]">Institution &amp; Data Isolation</div>
                <p className="text-[12px] text-[#5E706A]">
                  Signed in under <strong>{operator?.tenant_name || "AMYPO Institute of Technology"}</strong>.
                  Your marks, attendance, chat history, and resumes are strictly isolated to your account and institution.
                </p>
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    setBanner(null);
                    try {
                      const res = await axios.get(getApiUrl("/api/v1/privacy/export-my-data"));
                      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: "application/json" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `amypo_my_data_${operator?.username || "account"}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                      setBanner({ type: "success", text: "Your personal data export has been downloaded." });
                    } catch {
                      setBanner({ type: "error", text: "Unable to export personal data." });
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold bg-[#E3F2EE] text-[#0F6B5B] hover:bg-[#D2EAE3] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download my data (JSON)</span>
                </button>
              </div>

              {operator?.role !== "admin" && (
                <div className="rounded-xl p-4 bg-[#FBEAEA] border border-[#EBC2C2] space-y-2.5">
                  <div className="text-[13px] font-semibold text-[#962626] flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Erase &amp; Deactivate Account (DPDP / GDPR)</span>
                  </div>
                  <p className="text-[11.5px] text-[#7A2323]">
                    Permanently anonymizes your name, email, and phone and revokes all active sessions.
                  </p>
                  <div className="relative">
                    <input
                      type={showPwd ? "text" : "password"}
                      value={deletePwd}
                      onChange={(e) => setDeletePwd(e.target.value)}
                      placeholder="Enter current password"
                      className="input-field h-9 bg-white text-[12.5px] pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 z-10 text-[#7A8A84] hover:text-[#122620]"
                      aria-label={showPwd ? "Hide password" : "Show password"}
                      tabIndex={-1}
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    placeholder="Type DELETE to confirm"
                    className="input-field h-9 bg-white text-[12.5px]"
                  />
                  <button
                    type="button"
                    disabled={saving || deleteConfirm.trim().toUpperCase() !== "DELETE" || !deletePwd}
                    onClick={async () => {
                      setSaving(true);
                      setBanner(null);
                      try {
                        await axios.post(getApiUrl("/api/v1/privacy/delete-my-account"), {
                          password: deletePwd,
                          confirmation: deleteConfirm,
                        });
                        setBanner({ type: "success", text: "Account anonymized. Signing out…" });
                        setTimeout(() => window.location.reload(), 1200);
                      } catch (err: any) {
                        setBanner({ type: "error", text: err?.response?.data?.detail || "Account erasure failed." });
                      } finally {
                        setSaving(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg text-[12.5px] font-semibold bg-[#962626] text-white disabled:opacity-40"
                  >
                    Erase my account
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
