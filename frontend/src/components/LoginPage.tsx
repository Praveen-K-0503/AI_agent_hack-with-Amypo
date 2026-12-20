import { useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getApiUrl } from "../config";
import { AuraLogo } from "./AuraLogo";

interface LoginPageProps {
  onSuccess: () => void;
  initialTab?: "login" | "register";
  onBack?: () => void;
}

export function LoginPage({ onSuccess, initialTab = "login", onBack }: LoginPageProps) {
  const { login } = useAuth();

  const [tab, setTab] = useState<"login" | "register">(initialTab);
  const [forgotMode, setForgotMode] = useState<null | "request" | "reset">(null);
  const [resetIdentifier, setResetIdentifier] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("");
  const [phone, setPhone] = useState("");
  const [accountType, setAccountType] = useState<"student" | "faculty">("student");
  const [tenantId, setTenantId] = useState("amypo-default");
  const [colleges, setColleges] = useState<{ id: string; name: string; domain?: string | null }[]>([]);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const reset = () => {
    setError("");
    setSuccess("");
  };

  useEffect(() => {
    fetch(getApiUrl("/api/v1/tenants/public"))
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setColleges(list);
          setTenantId((cur) => cur || list[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const switchTab = (next: "login" | "register") => {
    setTab(next);
    setForgotMode(null);
    reset();
    setUsername("");
    setFullName("");
    setEmail("");
    setDepartment("");
    setPhone("");
    setAccountType("student");
    setPassword("");
    setConfirmPassword("");
    setShowPwd(false);
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    reset();
    const idVal = resetIdentifier.trim();
    if (!idVal) {
      setError("Enter your username or email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/operator/forgot-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: idVal }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Unable to request password reset.");
      if (data.reset_token) {
        setResetToken(data.reset_token);
        setSuccess("Reset code generated. Enter your new password below.");
      } else {
        setSuccess(data.message || "If an active account matches, a reset code has been sent.");
      }
      setForgotMode("reset");
    } catch (err: any) {
      setError(err?.message || "Unable to request password reset.");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    reset();
    if (!resetToken.trim()) {
      setError("Enter the reset code.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/operator/reset-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken.trim(), new_password: newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Unable to reset password.");
      setForgotMode(null);
      setTab("login");
      setResetToken("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPassword("");
      setSuccess("Password updated successfully. You can now sign in.");
    } catch (err: any) {
      setError(err?.message || "Unable to reset password.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    reset();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setLoading(true);
    try {
      await login(cleanEmail, password);
      onSuccess();
    } catch (err: any) {
      setError(err?.message || "Invalid email or password.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    reset();
    const cleanUsername = username.trim();
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanDept = department.trim();
    const cleanPhone = phone.trim();

    if (cleanName.length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,64}$/.test(cleanUsername)) {
      setError("Username must be 3–64 characters using letters, numbers, dots, underscores, or hyphens.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/operator/register"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: cleanUsername,
          password,
          full_name: cleanName,
          email: cleanEmail,
          department: cleanDept,
          phone: cleanPhone,
          account_type: accountType,
          tenant_id: tenantId,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Registration failed.");
      setSuccess(`Account created as ${data.role.replace(/_/g, " ")}. Signing in…`);
      await login(cleanEmail, password);
      setTimeout(() => onSuccess(), 600);
    } catch (err: any) {
      if (err?.name === "AbortError" || err?.name === "TypeError") {
        setError("Unable to reach the server. Please verify the API is running and try again.");
      } else {
        setError(err?.message || "Registration failed.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full flex"
      style={{ background: "var(--bg-base)", color: "var(--text-primary)" }}
    >
      {/* ── LEFT PANEL — Deep Botanical Pine Anchor ────────────────────── */}
      <aside
        className="hidden lg:flex flex-col justify-between w-[48%] max-w-[600px] flex-shrink-0 p-12 xl:p-16 relative overflow-hidden"
        style={{ background: "#122620", color: "#F4F1EA" }}
      >
        {/* Architectural photography backdrop with deep pine editorial overlay */}
        <img
          src="/campus-atrium.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-30 mix-blend-luminosity scale-[1.02] pointer-events-none"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "linear-gradient(165deg, rgba(18,38,32,0.88) 0%, rgba(18,38,32,0.72) 48%, rgba(18,38,32,0.94) 100%)",
          }}
        />
        {/* Subtle structural grid lines on pine */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(244,241,234,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(244,241,234,0.05) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
            maskImage:
              "radial-gradient(ellipse 85% 75% at 25% 35%, black 25%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 85% 75% at 25% 35%, black 25%, transparent 100%)",
          }}
        />

        {/* Inverted Brand Mark */}
        <div className="relative z-10">
          <AuraLogo size={34} withWordmark inverted />
        </div>

        {/* Center Editorial Statement */}
        <div className="relative z-10 max-w-md">
          <h1 className="text-[38px] xl:text-[44px] font-semibold leading-[1.1] tracking-[-0.03em] text-[#F4F1EA]">
            Campus intelligence, under control.
          </h1>
          <p className="mt-5 text-[15px] leading-[1.68] text-[#B8C7C1]">
            Ask verified academic and placement questions while every automated
            action is screened, approved, and logged on-premise.
          </p>
        </div>

        {/* Minimal Spec Strip */}
        <div className="relative z-10">
          <div
            className="grid grid-cols-3 gap-6 pt-6"
            style={{ borderTop: "1px solid rgba(244,241,234,0.16)" }}
          >
            <div>
              <div className="text-[11px] uppercase tracking-[0.08em] text-[#8FA39C]">
                Answers
              </div>
              <div className="mt-1 text-[13px] font-semibold text-[#F4F1EA]">
                Source-Cited
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-[0.08em] text-[#8FA39C]">
                Access Control
              </div>
              <div className="mt-1 text-[13px] font-semibold text-[#F4F1EA]">
                Role Permissions
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-[0.08em] text-[#8FA39C]">
                Oversight
              </div>
              <div className="mt-1 text-[13px] font-semibold text-[#F4F1EA]">
                Verified History
              </div>
            </div>
          </div>

          <div className="mt-8 text-[12px] text-[#7D928B]">
            © {new Date().getFullYear()} AMYPO Campus
          </div>
        </div>
      </aside>

      {/* ── RIGHT PANEL — Warm Alabaster Form Canvas ───────────────────── */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-[376px]">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mb-8 text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors hover:text-[#0F6B5B]"
              style={{ color: "var(--text-muted)" }}
            >
              <span>← Back to home</span>
            </button>
          )}
          {/* Mobile Brand Mark */}
          <div className="lg:hidden mb-10">
            <AuraLogo size={32} withWordmark />
          </div>

          {/* Header */}
          <div className="mb-7">
            <h2 className="text-[26px] font-semibold tracking-[-0.025em] text-[#122620]">
              {forgotMode
                ? "Reset password"
                : tab === "login"
                ? "Sign in"
                : "Create account"}
            </h2>
            <p className="mt-1.5 text-[14px]" style={{ color: "var(--text-secondary)" }}>
              {forgotMode === "request"
                ? "Enter your username or email to receive a reset code."
                : forgotMode === "reset"
                ? "Choose a new password for your account."
                : tab === "login"
                ? "Enter your account credentials to continue."
                : "Register a new account for the campus workspace."}
            </p>
          </div>

          {/* Underline Tabs */}
          {!forgotMode && (
            <div
              className="flex gap-6 mb-7"
              style={{ borderBottom: "1px solid var(--border)" }}
            >
              {(["login", "register"] as const).map((t) => {
                const active = tab === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => switchTab(t)}
                    className="pb-2.5 text-[13.5px] font-semibold transition-colors relative"
                    style={{ color: active ? "#122620" : "#5E706A" }}
                  >
                    {t === "login" ? "Sign in" : "Register"}
                    {active && (
                      <span
                        className="absolute left-0 right-0 -bottom-[1px] h-[2px]"
                        style={{ background: "#0F6B5B" }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Alerts */}
          {success && (
            <div
              className="mb-5 px-3.5 py-2.5 rounded-lg flex items-center gap-2.5 text-[13px] font-medium"
              style={{
                background: "#E3F4ED",
                border: "1px solid #B7DEC9",
                color: "#0B5D40",
              }}
            >
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {error && (
            <div
              className="mb-5 px-3.5 py-2.5 rounded-lg flex items-start gap-2.5 text-[13px] font-medium"
              style={{
                background: "#FBEAEA",
                border: "1px solid #EBC2C2",
                color: "#962626",
              }}
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Forgot Password Flow */}
          {forgotMode === "request" ? (
            <form onSubmit={handleRequestReset} className="space-y-4">
              <div>
                <label
                  htmlFor="aura-reset-id"
                  className="block text-[12.5px] font-semibold mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Username or email address
                </label>
                <input
                  id="aura-reset-id"
                  type="text"
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  placeholder="Enter your username or email"
                  required
                  autoFocus
                  className="input-field h-11"
                />
              </div>

              <button type="submit" disabled={loading} className="btn-primary w-full h-11 justify-center mt-2">
                {loading ? "Sending…" : "Send reset code"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setForgotMode(null);
                  reset();
                }}
                className="w-full text-center text-[12.5px] font-semibold pt-1 hover:text-[#0F6B5B] transition-colors"
                style={{ color: "var(--text-muted)" }}
              >
                ← Back to sign in
              </button>
            </form>
          ) : forgotMode === "reset" ? (
            <form onSubmit={handleConfirmReset} className="space-y-4">
              <div>
                <label
                  htmlFor="aura-reset-code"
                  className="block text-[12.5px] font-semibold mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Reset code
                </label>
                <input
                  id="aura-reset-code"
                  type="text"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste your reset code"
                  required
                  className="input-field h-11 mono text-[12.5px]"
                />
              </div>
              <div>
                <label
                  htmlFor="aura-new-password"
                  className="block text-[12.5px] font-semibold mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  New password
                </label>
                <div className="relative">
                  <input
                    id="aura-new-password"
                    type={showPwd ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    className="input-field h-11 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-10 transition-colors hover:text-[#122620]"
                    style={{ color: "var(--text-muted)" }}
                    aria-label={showPwd ? "Hide password" : "Show password"}
                    tabIndex={-1}
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label
                  htmlFor="aura-confirm-new-password"
                  className="block text-[12.5px] font-semibold mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Confirm new password
                </label>
                <div className="relative">
                  <input
                    id="aura-confirm-new-password"
                    type={showPwd ? "text" : "password"}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Confirm your new password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    className="input-field h-11 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-10 transition-colors hover:text-[#122620]"
                    style={{ color: "var(--text-muted)" }}
                    aria-label={showPwd ? "Hide password" : "Show password"}
                    tabIndex={-1}
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full h-11 justify-center mt-2">
                {loading ? "Updating…" : "Update password"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(null);
                  reset();
                }}
                className="w-full text-center text-[12.5px] font-semibold pt-1 hover:text-[#0F6B5B] transition-colors"
                style={{ color: "var(--text-muted)" }}
              >
                ← Back to sign in
              </button>
            </form>
          ) : (
          /* Form */
          <form
            onSubmit={tab === "login" ? handleLogin : handleRegister}
            className="space-y-4"
          >
            {tab === "login" ? (
              <div>
                <label
                  htmlFor="aura-login-email"
                  className="block text-[12.5px] font-semibold mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Email address
                </label>
                <input
                  id="aura-login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@institution.edu"
                  required
                  autoComplete="email"
                  autoFocus
                  className="input-field h-11"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="aura-username"
                  className="block text-[12.5px] font-semibold mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Username
                </label>
                <input
                  id="aura-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Choose a username"
                  required
                  minLength={3}
                  maxLength={64}
                  pattern="[a-zA-Z0-9._-]{3,64}"
                  autoComplete="username"
                  autoFocus
                  className="input-field h-11"
                />
              </div>
            )}

            {tab === "register" && (
              <>
                <div>
                  <label className="block text-[12.5px] font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
                    I am signing up as
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        { value: "student", label: "Student", hint: "Q&A & placements" },
                        { value: "faculty", label: "Faculty", hint: "Academic & oversight" },
                      ] as const
                    ).map((opt) => {
                      const selected = accountType === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setAccountType(opt.value)}
                          className="px-3.5 py-2 rounded-lg text-left transition-colors"
                          style={{
                            background: selected ? "#E3F2EE" : "#FFFFFF",
                            border: selected ? "1.5px solid #0F6B5B" : "1px solid #CFC7B8",
                          }}
                        >
                          <div className="text-[13px] font-semibold text-[#122620]">{opt.label}</div>
                          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{opt.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {colleges.length > 0 && (
                  <div>
                    <label htmlFor="amypo-college" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                      College / Institution
                    </label>
                    <select
                      id="amypo-college"
                      value={tenantId}
                      onChange={(e) => setTenantId(e.target.value)}
                      className="input-field h-10 bg-white"
                    >
                      {colleges.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}{c.domain ? ` (${c.domain})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="aura-fullname" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                      Full name
                    </label>
                    <input
                      id="aura-fullname"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      required
                      autoComplete="name"
                      className="input-field h-10"
                    />
                  </div>
                  <div>
                    <label htmlFor="aura-email" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                      Email address
                    </label>
                    <input
                      id="aura-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@institution.edu"
                      required
                      autoComplete="email"
                      className="input-field h-10"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="aura-department" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                      Department
                    </label>
                    <input
                      id="aura-department"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Your department"
                      className="input-field h-10"
                    />
                  </div>
                  <div>
                    <label htmlFor="aura-phone" className="block text-[12.5px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                      Phone <span className="font-normal opacity-70">(optional)</span>
                    </label>
                    <input
                      id="aura-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Phone number"
                      autoComplete="tel"
                      className="input-field h-10"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="aura-password"
                  className="block text-[12.5px] font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Password
                </label>
                {tab === "login" && (
                  <button
                    type="button"
                    onClick={() => {
                      reset();
                      setResetIdentifier(email);
                      setForgotMode("request");
                    }}
                    className="text-[12px] font-semibold text-[#0F6B5B] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="aura-password"
                  type={showPwd ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tab === "register" ? "At least 8 characters" : "Enter your password"}
                  required
                  minLength={tab === "register" ? 8 : 1}
                  autoComplete={tab === "login" ? "current-password" : "new-password"}
                  className="input-field h-11 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-10 transition-colors hover:text-[#122620]"
                  style={{ color: "var(--text-muted)" }}
                  aria-label={showPwd ? "Hide password" : "Show password"}
                  tabIndex={-1}
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {tab === "register" && (
              <div>
                <label
                  htmlFor="aura-confirm-password"
                  className="block text-[12.5px] font-semibold mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Confirm password
                </label>
                <div className="relative">
                  <input
                    id="aura-confirm-password"
                    type={showPwd ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm your password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    className="input-field h-11 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-10 transition-colors hover:text-[#122620]"
                    style={{ color: "var(--text-muted)" }}
                    aria-label={showPwd ? "Hide password" : "Show password"}
                    tabIndex={-1}
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full h-11 justify-center mt-2"
            >
              {loading ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-[#F4F1EA]/40 border-t-[#F4F1EA] rounded-full animate-spin" />
                  <span>{tab === "login" ? "Signing in…" : "Creating…"}</span>
                </>
              ) : (
                <>
                  <span>{tab === "login" ? "Continue" : "Create account"}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>
          )}
        </div>
      </main>
    </div>
  );
}
