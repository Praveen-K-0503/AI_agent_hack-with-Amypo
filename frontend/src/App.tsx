import { useState, useEffect, useRef } from "react";
import { useHealth } from "./hooks/useHealth";
import { useAuditLogs } from "./hooks/useAuditLogs";
import { useApprovalsWS } from "./hooks/useApprovalsWS";
import { MonitorView } from "./components/MonitorView";
import { AgentManagement } from "./components/AgentManagement";
import { ModelGovernance } from "./components/ModelGovernance";
import { SecurityDashboard } from "./components/SecurityDashboard";
import { LandingPage } from "./components/LandingPage";
import { WelcomePage } from "./components/WelcomePage";
import { QAPortal } from "./components/QAPortal";
import { LoginPage } from "./components/LoginPage";
import { AuraLogo } from "./components/AuraLogo";
import { useAuth } from "./context/AuthContext";
import {
  LogOut,
  Menu,
  X,
  Bell,
  User,
  CheckCircle2,
} from "lucide-react";

type TabId = "overview" | "qa" | "monitor" | "agents" | "models" | "security";

const NAV_ITEMS: { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "qa",       label: "Ask & Placements" },
  { id: "monitor",  label: "Monitor" },
  { id: "agents",   label: "Agents" },
  { id: "models",   label: "Models" },
  { id: "security", label: "Security" },
];

export default function App() {
  const { health } = useHealth();
  const {
    logs,
    prependLog,
    updateLogDecision,
    loading: logsLoading,
    refetch: refetchLogs,
  } = useAuditLogs();

  const { queue, connected: wsConnected, removeApproval, refetchPending } = useApprovalsWS({
    onActionEvaluated: (action) => prependLog(action as any),
    onApprovalResolved: (data) => {
      if (data.action_log_id) updateLogDecision(data.action_log_id, data.decision);
      refetchLogs();
    },
    onNewApproval: () => refetchLogs(),
  });

  const { token, operator, logout, isLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [authView, setAuthView] = useState<null | "login" | "register">(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
    setProfileOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [activeTab]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  if (isLoading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: "var(--bg-base)" }}
      >
        <div className="flex flex-col items-center gap-4">
          <AuraLogo size={36} />
          <div className="w-5 h-5 border-2 border-[#DDD6C8] border-t-[#0F6B5B] rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (!token) {
    if (authView) {
      return (
        <LoginPage
          initialTab={authView}
          onBack={() => setAuthView(null)}
          onSuccess={() => {
            setAuthView(null);
            setActiveTab("overview");
          }}
        />
      );
    }
    return <WelcomePage onOpenAuth={(mode) => setAuthView(mode)} />;
  }

  const systemHealthy = health?.services?.database === "healthy";

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: "var(--bg-base)", color: "var(--text-primary)" }}
    >
      {/* ── TOP NAVIGATION BAR ─────────────────────────────────────────── */}
      <header
        className="sticky top-0 z-50 w-full backdrop-blur-md"
        style={{
          height: "var(--header-h)",
          background: "rgba(255, 255, 255, 0.90)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-4">
          <button
            onClick={() => setActiveTab("overview")}
            className="flex items-center hover:opacity-85 transition-opacity"
            aria-label="Go to Overview"
          >
            <AuraLogo size={30} withWordmark />
          </button>

          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className="px-3.5 py-2 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap"
                  style={{
                    color: active ? "#0F6B5B" : "#3E524C",
                    background: active ? "#E3F2EE" : "transparent",
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <div
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold"
              style={{
                background: systemHealthy ? "#E3F4ED" : "#FDF2DF",
                border: `1px solid ${systemHealthy ? "#B7DEC9" : "#EBD0A2"}`,
                color: systemHealthy ? "#0B5D40" : "#8A4F07",
              }}
              title={`Database: ${health?.services?.database || "unknown"} · Stream: ${wsConnected ? "connected" : "polling"}`}
            >
              <span className={`status-dot ${systemHealthy ? "online" : "warning"}`} />
              <span>{systemHealthy ? "Operational" : "Connecting"}</span>
            </div>

            {queue.length > 0 && (
              <button
                onClick={() => setActiveTab("monitor")}
                className="relative p-2 rounded-lg transition-colors hover:bg-[#FDF2DF]"
                style={{
                  border: "1px solid #EBD0A2",
                  background: "#FFFFFF",
                  color: "#8A4F07",
                }}
                title={`${queue.length} pending review(s)`}
              >
                <Bell className="w-3.5 h-3.5" />
                <span
                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center"
                  style={{ background: "#B4690E", color: "#FFFFFF" }}
                >
                  {queue.length}
                </span>
              </button>
            )}

            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setProfileOpen((v) => !v)}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg transition-colors hover:bg-[#ECE7DC]"
                style={{ background: "#FFFFFF", border: "1px solid var(--border)" }}
                aria-expanded={profileOpen}
                aria-label="User profile"
              >
                <span
                  className="w-6 h-6 rounded-md flex items-center justify-center text-[11px] font-bold"
                  style={{ background: "#122620", color: "#F4F1EA" }}
                >
                  {operator?.username?.[0]?.toUpperCase() ?? "U"}
                </span>
                <span className="hidden sm:inline text-[12.5px] font-semibold text-[#122620] max-w-[110px] truncate">
                  {operator?.username}
                </span>
              </button>

              {profileOpen && (
                <div
                  className="absolute right-0 mt-2 w-64 rounded-xl p-4 shadow-xl animate-fade-in z-50 bg-white"
                  style={{ border: "1px solid var(--border)" }}
                >
                  <div className="flex items-center gap-3 pb-3" style={{ borderBottom: "1px solid var(--border)" }}>
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0"
                      style={{ background: "#122620", color: "#F4F1EA" }}
                    >
                      {operator?.username?.[0]?.toUpperCase() ?? "U"}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[#122620] truncate">
                        {operator?.username}
                      </div>
                      <div className="text-[11px] font-bold uppercase tracking-wider mt-0.5 text-[#0F6B5B]">
                        {operator?.role ?? "operator"}
                      </div>
                    </div>
                  </div>

                  <div className="py-3 space-y-2 text-[12px]">
                    <div className="flex items-center justify-between">
                      <span style={{ color: "var(--text-muted)" }}>Account ID</span>
                      <span className="mono text-[#122620] truncate max-w-[125px]">
                        {operator?.id || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span style={{ color: "var(--text-muted)" }}>Database</span>
                      <span className="inline-flex items-center gap-1 font-medium text-[#0B5D40]">
                        <CheckCircle2 className="w-3 h-3" />
                        {health?.services?.database ?? "active"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span style={{ color: "var(--text-muted)" }}>Live stream</span>
                      <span className="font-medium text-[#122620]">
                        {wsConnected ? "WebSocket" : "Auto-sync"}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      setActiveTab("security");
                    }}
                    className="btn-ghost w-full justify-start py-2 px-3 text-[12.5px]"
                  >
                    <User className="w-3.5 h-3.5 text-[#0F6B5B]" />
                    <span>Workspace security</span>
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={logout}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors hover:bg-[#FBEAEA] hover:text-[#962626] hover:border-[#EBC2C2]"
              style={{
                background: "#FFFFFF",
                border: "1px solid var(--border)",
                color: "var(--text-secondary)",
              }}
              title="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>

            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg transition-colors bg-white hover:bg-[#ECE7DC]"
              style={{ border: "1px solid var(--border)", color: "var(--text-primary)" }}
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div
            className="lg:hidden px-4 pb-4 pt-2 space-y-1 shadow-lg bg-white"
            style={{ borderBottom: "1px solid var(--border)" }}
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className="w-full text-left px-3.5 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors"
                  style={{
                    color: active ? "#0F6B5B" : "#3E524C",
                    background: active ? "#E3F2EE" : "transparent",
                  }}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              onClick={logout}
              className="w-full text-left px-3.5 py-2.5 rounded-lg text-[13.5px] font-semibold flex items-center gap-2 mt-2 text-[#962626]"
              style={{ borderTop: "1px solid var(--border)" }}
            >
              <LogOut className="w-4 h-4" />
              <span>Sign out</span>
            </button>
          </div>
        )}
      </header>

      {/* ── MAIN CONTENT ───────────────────────────────────────────────── */}
      <main className="flex-1 w-full">
        {activeTab === "overview" && (
          <LandingPage
            onLaunchDashboard={() => setActiveTab("monitor")}
            onGoToQA={() => setActiveTab("qa")}
          />
        )}

        {activeTab === "qa" && (
          <div className="animate-scale-in max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-6">
            <QAPortal />
          </div>
        )}

        {activeTab === "monitor" && (
          <div className="animate-scale-in">
            <MonitorView
              logs={logs}
              logsLoading={logsLoading}
              refetchLogs={refetchLogs}
              prependLog={prependLog}
              updateLogDecision={updateLogDecision}
              queue={queue}
              removeApproval={removeApproval}
              refetchPending={refetchPending}
              wsConnected={wsConnected}
              health={health}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          </div>
        )}

        {activeTab === "agents" && (
          <div className="animate-scale-in max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-8">
            <AgentManagement />
          </div>
        )}

        {activeTab === "models" && (
          <div className="animate-scale-in max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-8">
            <ModelGovernance />
          </div>
        )}

        {activeTab === "security" && (
          <div className="animate-scale-in max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-8">
            <SecurityDashboard />
          </div>
        )}
      </main>

      {/* ── FOOTER ─────────────────────────────────────────────────────── */}
      <footer className="w-full mt-auto bg-white" style={{ borderTop: "1px solid var(--border)" }}>
        <div className="max-w-7xl mx-auto px-6 lg:px-10 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="space-y-2.5">
            <AuraLogo size={26} withWordmark />
            <p className="text-[12.5px] max-w-xs" style={{ color: "var(--text-muted)" }}>
              Campus knowledge, placement matching, and governed action control in one local-first platform.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className="hover:text-[#0F6B5B] transition-colors"
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>
            © {new Date().getFullYear()} AURA
          </div>
        </div>
      </footer>
    </div>
  );
}
