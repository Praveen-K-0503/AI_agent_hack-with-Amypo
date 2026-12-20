import { lazy, Suspense, useState, useEffect, useMemo, useRef } from "react";
import { useHealth } from "./hooks/useHealth";
import { useAuditLogs } from "./hooks/useAuditLogs";
import { useApprovalsWS } from "./hooks/useApprovalsWS";
import { LandingPage } from "./components/LandingPage";
import { WelcomePage } from "./components/WelcomePage";
import { LoginPage } from "./components/LoginPage";
import { AuraLogo } from "./components/AuraLogo";
import { NotificationCenter } from "./components/NotificationCenter";
import { ProfileSettingsModal } from "./components/ProfileSettingsModal";
import { AdminShell, type AdminTabId } from "./components/AdminShell";
import { useAuth } from "./context/AuthContext";
import { getApiUrl } from "./config";

const MonitorView = lazy(() => import("./components/MonitorView").then((m) => ({ default: m.MonitorView })));
const AgentManagement = lazy(() => import("./components/AgentManagement").then((m) => ({ default: m.AgentManagement })));
const ModelGovernance = lazy(() => import("./components/ModelGovernance").then((m) => ({ default: m.ModelGovernance })));
const SecurityDashboard = lazy(() => import("./components/SecurityDashboard").then((m) => ({ default: m.SecurityDashboard })));
const QAPortal = lazy(() => import("./components/QAPortal").then((m) => ({ default: m.QAPortal })));
const KnowledgeHubPanel = lazy(() => import("./components/KnowledgeHubPanel").then((m) => ({ default: m.KnowledgeHubPanel })));
const StudentPortal = lazy(() => import("./components/StudentPortal").then((m) => ({ default: m.StudentPortal })));
const FacultyPortal = lazy(() => import("./components/FacultyPortal").then((m) => ({ default: m.FacultyPortal })));
const FacultyAttendance = lazy(() => import("./components/FacultyAttendance").then((m) => ({ default: m.FacultyAttendance })));
const AdminPeoplePanel = lazy(() => import("./components/AdminPeoplePanel").then((m) => ({ default: m.AdminPeoplePanel })));

function PortalLoader() {
  return (
    <div className="min-h-[45vh] flex items-center justify-center">
      <div className="flex items-center gap-3 text-[13px] font-medium text-[#5E706A]">
        <div className="w-5 h-5 rounded-full border-2 border-[#0F6B5B] border-t-transparent animate-spin" />
        <span>Loading workspace…</span>
      </div>
    </div>
  );
}
import {
  LogOut,
  Menu,
  X,
  User,
  Settings,
  CheckCircle2,
} from "lucide-react";

type TabId = "overview" | "qa" | "attendance" | "people" | "monitor" | "agents" | "models" | "security";

const NAV_ITEMS: { id: TabId; label: string; requiredPermission?: string; onlyRole?: string }[] = [
  { id: "overview",   label: "Home" },
  { id: "qa",         label: "Ask & Placements", requiredPermission: "qa:ask" },
  { id: "attendance", label: "Attendance", onlyRole: "faculty" },
  { id: "people",     label: "People", requiredPermission: "operators:manage" },
  { id: "monitor",    label: "Monitor", requiredPermission: "audit:read" },
  { id: "agents",     label: "Agents", requiredPermission: "agents:read" },
  { id: "models",     label: "Models", requiredPermission: "models:read" },
  { id: "security",   label: "Security", requiredPermission: "audit:verify" },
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

  const { token, operator, hasPermission, logout, isLoading } = useAuth();
  const role = operator?.role;
  const visibleNavItems = useMemo(
    () =>
      NAV_ITEMS.filter((item) => {
        if (item.onlyRole && role !== item.onlyRole) {
          return false;
        }
        if (role === "student") {
          return item.id === "overview" || item.id === "qa";
        }
        if (role === "faculty" && item.id === "qa") {
          return false;
        }
        return !item.requiredPermission || hasPermission(item.requiredPermission);
      }),
    [role, hasPermission]
  );
  const canAccessTab = (tab: TabId) => visibleNavItems.some((item) => item.id === tab);

  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [authView, setAuthView] = useState<null | "login" | "register">(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
    setProfileOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [activeTab]);

  useEffect(() => {
    if (token && !visibleNavItems.some((item) => item.id === activeTab)) {
      setActiveTab("overview");
    }
  }, [token, activeTab, visibleNavItems]);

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

  // Dedicated sidebar experience strictly for authenticated student accounts
  if (role === "student") {
    return (
      <Suspense fallback={<PortalLoader />}>
        <StudentPortal />
      </Suspense>
    );
  }

  // Dedicated sidebar experience strictly for authenticated faculty accounts
  if (role === "faculty") {
    return (
      <Suspense fallback={<PortalLoader />}>
        <FacultyPortal />
      </Suspense>
    );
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
            aria-label="Go to Home"
          >
            <AuraLogo size={30} withWordmark />
          </button>

          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
            {visibleNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className="nav-pill px-3.5 py-2 rounded-lg text-[13.5px] font-medium whitespace-nowrap"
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
              title={systemHealthy ? "All campus services are operational" : "Reconnecting to campus services"}
            >
              <span className={`status-dot ${systemHealthy ? "online pulse-live" : "warning"}`} />
              <span>{systemHealthy ? "Operational" : "Connecting"}</span>
            </div>

            <NotificationCenter
              queue={queue}
              logs={logs}
              health={health}
              wsConnected={wsConnected}
              onNavigate={(tab) => setActiveTab(tab)}
              onRemoveApproval={removeApproval}
              onRefetchPending={refetchPending}
              onRefetchLogs={refetchLogs}
            />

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
                        {operator?.full_name || operator?.username}
                      </div>
                      <div className="text-[11px] font-bold uppercase tracking-wider mt-0.5 text-[#0F6B5B]">
                        {(operator?.role ?? "student").replace(/_/g, " ")}
                      </div>
                    </div>
                  </div>

                  <div className="py-3 space-y-2 text-[12px]">
                    {operator?.email && (
                      <div className="flex items-center justify-between gap-2">
                        <span style={{ color: "var(--text-muted)" }}>Email</span>
                        <span className="text-[#122620] truncate max-w-[155px]">{operator.email}</span>
                      </div>
                    )}
                    {operator?.department && (
                      <div className="flex items-center justify-between gap-2">
                        <span style={{ color: "var(--text-muted)" }}>Department</span>
                        <span className="text-[#122620] truncate max-w-[155px]">{operator.department}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span style={{ color: "var(--text-muted)" }}>Username</span>
                      <span className="mono text-[#122620] truncate max-w-[125px]">
                        {operator?.username || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span style={{ color: "var(--text-muted)" }}>Account status</span>
                      <span className="inline-flex items-center gap-1 font-medium text-[#0B5D40]">
                        <CheckCircle2 className="w-3 h-3" />
                        Active
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      setSettingsOpen(true);
                    }}
                    className="btn-ghost w-full justify-start py-2 px-3 text-[12.5px]"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#0F6B5B]" />
                    <span>Account settings</span>
                  </button>

                  {hasPermission("audit:verify") && (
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
                  )}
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
            {visibleNavItems.map((item) => {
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
        <Suspense fallback={<PortalLoader />}>
        {activeTab === "overview" && (
          <div className="page-enter">
            <LandingPage
              onLaunchDashboard={() => setActiveTab(canAccessTab("monitor") ? "monitor" : "overview")}
              onGoToQA={() => setActiveTab(canAccessTab("qa") ? "qa" : "overview")}
            />
          </div>
        )}

        {activeTab === "qa" && canAccessTab("qa") && (
          <div className="page-enter max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-6 space-y-6">
            <QAPortal />
            <KnowledgeHubPanel />
          </div>
        )}

        {activeTab === "attendance" && canAccessTab("attendance") && (
          <div className="page-enter max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-8">
            <FacultyAttendance />
          </div>
        )}

        {(activeTab === "monitor" || activeTab === "people" || activeTab === "agents" || activeTab === "models" || activeTab === "security") && (
          <AdminShell
            activeTab={activeTab as AdminTabId}
            onNavigate={(tab) => setActiveTab(tab)}
            availableTabs={(["monitor", "people", "agents", "models", "security"] as AdminTabId[]).filter((t) => canAccessTab(t))}
            systemHealthy={systemHealthy}
            pendingCount={queue.length}
          >
            {activeTab === "people" && canAccessTab("people") && <AdminPeoplePanel />}

            {activeTab === "monitor" && canAccessTab("monitor") && (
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
            )}

            {activeTab === "agents" && canAccessTab("agents") && <AgentManagement />}

            {activeTab === "models" && canAccessTab("models") && <ModelGovernance />}

            {activeTab === "security" && canAccessTab("security") && <SecurityDashboard />}
          </AdminShell>
        )}
        </Suspense>
      </main>

      {/* ── ACCOUNT SETTINGS MODAL ─────────────────────────────────────── */}
      <ProfileSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />

      {/* ── FOOTER ─────────────────────────────────────────────────────── */}
      <footer className="w-full mt-auto" style={{ borderTop: "1px solid var(--border)", background: "var(--bg-surface)" }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-[12px]" style={{ color: "var(--text-muted)" }}>
          <div className="flex items-center gap-3">
            <AuraLogo size={20} withWordmark />
            <span aria-hidden="true" className="text-[#DDD6C8]">|</span>
            <span>© {new Date().getFullYear()} AMYPO Campus</span>
          </div>

          <div className="flex items-center gap-5">
            <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: systemHealthy ? "#0B5D40" : "#8A4F07" }}>
              <span className={`status-dot ${systemHealthy ? "online pulse-live" : "warning"}`} />
              <span>{systemHealthy ? "Systems operational" : "Reconnecting"}</span>
            </span>
            {hasPermission("audit:verify") && (
              <button
                onClick={() => setActiveTab("security")}
                className="hover:text-[#0F6B5B] transition-colors font-medium"
              >
                Security
              </button>
            )}
            <a
              href={getApiUrl("/docs")}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#0F6B5B] transition-colors font-medium"
            >
              API Docs
            </a>
            <span className="mono text-[11px] opacity-75">v1.0</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
