import { useState } from "react";
import {
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ChevronDown,
} from "lucide-react";
import { useAuth, DEMO_CREDENTIALS } from "../context/AuthContext";
import { getApiUrl } from "../config";
import { AuraLogo } from "./AuraLogo";

interface LoginPageProps {
  onSuccess: () => void;
  initialTab?: "login" | "register";
  onBack?: () => void;
}

type OperatorSelfRole = "viewer" | "analyst";

export function LoginPage({ onSuccess, initialTab = "login", onBack }: LoginPageProps) {
  const { login } = useAuth();

  const [tab, setTab] = useState<"login" | "register">(initialTab);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<OperatorSelfRole>("analyst");
  const [showPwd, setShowPwd] = useState(false);
  const [showDemo, setShowDemo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const reset = () => {
    setError("");
    setSuccess("");
  };

  const switchTab = (next: "login" | "register") => {
    setTab(next);
    reset();
    setUsername("");
    setPassword("");
    setConfirmPassword("");
    setRole("analyst");
    setShowPwd(false);
  };

  const handleQuickLogin = (u: string, p: string) => {
    setUsername(u);
    setPassword(p);
    setTab("login");
    reset();
    setLoading(true);
    login(u, p)
      .then(() => onSuccess())
      .catch((err: any) => setError(err?.message || "Sign in failed."))
      .finally(() => setLoading(false));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    reset();
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setError("Enter both username and password.");
      return;
    }
    setLoading(true);
    try {
      await login(cleanUsername, password);
      onSuccess();
    } catch (err: any) {
      setError(err?.message || "Invalid username or password.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    reset();
    const cleanUsername = username.trim();
    if (cleanUsername.length < 3) {
      setError("Username must be at least 3 characters.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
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
        body: JSON.stringify({ username: cleanUsername, password, role }),
        signal: AbortSignal.timeout(5000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Registration failed.");
      setSuccess(`Account "${data.username}" created as ${data.role}. Signing in…`);
      await login(cleanUsername, password);
      setTimeout(() => onSuccess(), 600);
    } catch (err: any) {
      if (err?.name === "AbortError" || err?.name === "TypeError") {
        setError("Server unreachable. Use demo accounts below to continue.");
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
            © {new Date().getFullYear()} AURA Platform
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
              <span>← Back to overview</span>
            </button>
          )}
          {/* Mobile Brand Mark */}
          <div className="lg:hidden mb-10">
            <AuraLogo size={32} withWordmark />
          </div>

          {/* Header */}
          <div className="mb-7">
            <h2 className="text-[26px] font-semibold tracking-[-0.025em] text-[#122620]">
              {tab === "login" ? "Sign in" : "Create account"}
            </h2>
            <p className="mt-1.5 text-[14px]" style={{ color: "var(--text-secondary)" }}>
              {tab === "login"
                ? "Enter your operator credentials to continue."
                : "Register a new account for the campus workspace."}
            </p>
          </div>

          {/* Underline Tabs */}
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

          {/* Form */}
          <form
            onSubmit={tab === "login" ? handleLogin : handleRegister}
            className="space-y-4"
          >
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
                placeholder={tab === "login" ? "admin" : "e.g. ops_analyst (min 3 chars)"}
                required
                minLength={tab === "register" ? 3 : 1}
                autoComplete={tab === "login" ? "username" : "new-username"}
                autoFocus
                className="input-field h-11"
              />
            </div>

            {tab === "register" && (
              <div>
                <label className="block text-[12.5px] font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
                  Workspace role
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { value: "analyst", label: "Analyst", hint: "Monitor & review" },
                      { value: "viewer", label: "Viewer", hint: "Read-only access" },
                    ] as const
                  ).map((opt) => {
                    const selected = role === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setRole(opt.value)}
                        className="px-3.5 py-2.5 rounded-lg text-left transition-colors"
                        style={{
                          background: selected ? "#E3F2EE" : "#FFFFFF",
                          border: selected ? "1.5px solid #0F6B5B" : "1px solid #CFC7B8",
                        }}
                      >
                        <div className="text-[13px] font-semibold text-[#122620]">
                          {opt.label}
                        </div>
                        <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                          {opt.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                  Admin privileges are provisioned by an existing administrator.
                </p>
              </div>
            )}

            <div>
              <label
                htmlFor="aura-password"
                className="block text-[12.5px] font-semibold mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="aura-password"
                  type={showPwd ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tab === "register" ? "Min 6 characters" : "••••••••"}
                  required
                  minLength={tab === "register" ? 6 : 1}
                  autoComplete={tab === "login" ? "current-password" : "new-password"}
                  className="input-field h-11 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors hover:text-[#122620]"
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
                <input
                  id="aura-confirm-password"
                  type={showPwd ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className="input-field h-11"
                />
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

          {/* Discreet Collapsible Demo Access */}
          <div className="mt-8 pt-5" style={{ borderTop: "1px solid var(--border)" }}>
            <button
              type="button"
              onClick={() => setShowDemo((v) => !v)}
              className="w-full flex items-center justify-between text-[12.5px] font-medium transition-colors hover:text-[#122620]"
              style={{ color: "var(--text-muted)" }}
            >
              <span>Demo accounts</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  showDemo ? "rotate-180" : ""
                }`}
              />
            </button>

            {showDemo && (
              <div className="mt-3 space-y-1.5 animate-fade-in">
                {DEMO_CREDENTIALS.map((cred) => (
                  <button
                    key={cred.username}
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickLogin(cred.username, cred.password)}
                    className="w-full px-3.5 py-2.5 rounded-lg flex items-center justify-between text-left transition-colors bg-white hover:bg-[#ECE7DC]"
                    style={{ border: "1px solid var(--border)" }}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-[#122620]">
                        {cred.username}
                      </span>
                      <span className="mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                        / {cred.password}
                      </span>
                    </div>
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#0F6B5B]">
                      {cred.role}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
