import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Briefcase,
  CheckCircle2,
  Code2,
  Compass,
  ExternalLink,
  FileText,
  GraduationCap,
  Home,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Settings,
  Square,
  Target,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AuraLogo } from "./AuraLogo";
import { LandingPage } from "./LandingPage";
import { ProfileSettingsModal } from "./ProfileSettingsModal";
import { QAPortal } from "./QAPortal";
import { SkillCompetencyGraph } from "./SkillCompetencyGraph";
import { StudentMentorshipGoals } from "./StudentMentorshipGoals";
import { VoiceInterviewAgent } from "./VoiceInterviewAgent";
import { useAuth } from "../context/AuthContext";
import {
  studentApi,
  type AcademicsResponse,
  type InterviewAttempt,
  type InterviewQuestion,
  type LeetCodeStats,
  type McqGenerateResponse,
  type McqStats,
  type McqSubmitResponse,
  type PlacementCompanyOption,
  type RoadmapResponse,
  type StudentDashboardData,
  type StudentNotificationItem,
  type StudentProfileData,
  type StudentResumeItem,
} from "../services/studentApi";

type StudentTab =
  | "home"
  | "dashboard"
  | "profile"
  | "notifications"
  | "assistant"
  | "academics"
  | "roadmap"
  | "placement"
  | "resume"
  | "interviews"
  | "mentorship";

interface NavGroup {
  heading: string;
  items: { id: StudentTab; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const SIDEBAR_GROUPS: NavGroup[] = [
  {
    heading: "OVERVIEW",
    items: [
      { id: "home", label: "Home", icon: Home },
      { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
      { id: "profile", label: "My Profile", icon: User },
    ],
  },
  {
    heading: "ACADEMICS",
    items: [
      { id: "assistant", label: "AI Campus Assistant", icon: MessageSquare },
      { id: "academics", label: "Academic Intelligence", icon: GraduationCap },
      { id: "roadmap", label: "Learning Roadmap", icon: Compass },
    ],
  },
  {
    heading: "CAREER & PLACEMENT",
    items: [
      { id: "placement", label: "Placement Intelligence", icon: Briefcase },
      { id: "resume", label: "AI Resume Analyzer", icon: FileText },
      { id: "interviews", label: "AI Mock Interviews", icon: Mic },
      { id: "mentorship", label: "Mentorship & Goals", icon: Target },
    ],
  },
];

function formatError(err: unknown, fallback: string): string {
  const anyErr = err as { response?: { data?: { detail?: string } }; message?: string };
  return anyErr?.response?.data?.detail || anyErr?.message || fallback;
}

function StatusBanner({ banner, onClose }: { banner: { type: "success" | "error"; text: string } | null; onClose: () => void }) {
  if (!banner) return null;
  const ok = banner.type === "success";
  return (
    <div
      className="flex items-start justify-between gap-3 px-4 py-3 rounded-lg text-[13px] mb-5"
      style={{
        background: ok ? "#E3F4ED" : "#FBEAEA",
        border: `1px solid ${ok ? "#B7DEC9" : "#EBC2C2"}`,
        color: ok ? "#0B5D40" : "#962626",
      }}
    >
      <div className="flex items-start gap-2">
        {ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
        <span>{banner.text}</span>
      </div>
      <button onClick={onClose} aria-label="Dismiss message" className="opacity-70 hover:opacity-100">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

function EmptyState({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-[#DDD6C8] bg-[#FAF8F4] px-6 py-8 text-center">
      <p className="text-[14px] font-semibold text-[#122620]">{title}</p>
      <p className="text-[12.5px] text-[#5C6E68] mt-1 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

function Card({ title, subtitle, action, children, className = "" }: { title?: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`bg-white border border-[#DDD6C8] rounded-xl p-5 shadow-sm ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            {title && <h2 className="text-[15px] font-semibold text-[#122620]">{title}</h2>}
            {subtitle && <p className="text-[12px] text-[#5C6E68] mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StudentPortal() {
  const { operator, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<StudentTab>("home");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const navigate = (tab: StudentTab) => {
    setActiveTab(tab);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-[#DDD6C8]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#DDD6C8]">
        <button onClick={() => navigate("home")} className="flex items-center gap-2">
          <AuraLogo size={26} withWordmark />
        </button>
        <button onClick={() => setMobileOpen(false)} className="lg:hidden p-1.5 rounded-md hover:bg-[#ECE7DC]" aria-label="Close menu">
          <X className="w-4 h-4 text-[#122620]" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Student portal navigation">
        {SIDEBAR_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="px-3 mb-1.5 text-[10.5px] font-semibold tracking-[0.08em] text-[#6B7B75]">
              {group.heading}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] transition-colors"
                    style={{
                      background: active ? "#E3F2EE" : "transparent",
                      color: active ? "#0F6B5B" : "#3E524C",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === "notifications" && unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#B4690E] text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-[#DDD6C8] space-y-2">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <div className="w-8 h-8 rounded-lg bg-[#122620] text-[#F4F1EA] flex items-center justify-center text-xs font-bold flex-shrink-0">
            {(operator?.full_name || operator?.username || "S")[0].toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-[#122620] truncate">
              {operator?.full_name || operator?.username}
            </p>
            <p className="text-[11px] text-[#0F6B5B] font-medium">Student Portal</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-[12.5px] font-medium border border-[#DDD6C8] text-[#3E524C] hover:bg-[#FBEAEA] hover:text-[#962626] hover:border-[#EBC2C2] transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  const pageTitle =
    activeTab === "notifications"
      ? "Notifications"
      : SIDEBAR_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeTab)?.label ?? "Dashboard";

  return (
    <div className="min-h-screen flex bg-[#F4F1EA] text-[#122620]">
      {/* Desktop Vertical Sidebar */}
      <aside className="hidden lg:block w-64 flex-shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[82vw] h-full shadow-xl">{renderSidebarContent()}</div>
          <div className="flex-1 bg-black/30" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-40 w-full h-16 px-4 sm:px-6 bg-white/95 backdrop-blur-md border-b border-[#DDD6C8] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#DDD6C8] bg-white"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4 text-[#122620]" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[16px] font-semibold text-[#122620] truncate">{pageTitle}</h1>
              <p className="text-[11px] text-[#5C6E68] hidden sm:block">Student Portal</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate("notifications")}
              className="relative p-2 rounded-lg border border-[#DDD6C8] bg-white hover:bg-[#FAF8F4]"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4 text-[#3E524C]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#B4690E] text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white hover:bg-[#FAF8F4] text-[12.5px] font-medium text-[#3E524C]"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Account</span>
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className={activeTab === "home" ? "flex-1 w-full" : "flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6"}>
          {activeTab === "home" && (
            <LandingPage
              onLaunchDashboard={() => navigate("dashboard")}
              onGoToQA={() => navigate("assistant")}
            />
          )}
          {activeTab === "dashboard" && (
            <DashboardView onNavigate={navigate} onUnreadChange={setUnreadCount} />
          )}
          {activeTab === "profile" && (
            <ProfileView onOpenAccountSettings={() => setSettingsOpen(true)} />
          )}
          {activeTab === "notifications" && (
            <NotificationsView onUnreadChange={setUnreadCount} />
          )}
          {activeTab === "mentorship" && (
            <StudentMentorshipGoals />
          )}
          {activeTab === "assistant" && (
            <div className="space-y-4">
              <div className="bg-white border border-[#DDD6C8] rounded-xl px-5 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#122620]">AI Campus Assistant</h2>
                  <p className="text-[12px] text-[#5C6E68]">Verified answers from campus records with citations and built-in safety checks.</p>
                </div>
                <span className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#E3F2EE] text-[#0F6B5B]">Verified Assistant</span>
              </div>
              <QAPortal initialSubTab="chat" />
            </div>
          )}
          {activeTab === "academics" && <AcademicsView />}
          {activeTab === "roadmap" && <RoadmapView />}
          {activeTab === "placement" && (
            <div className="space-y-4">
              <div className="bg-white border border-[#DDD6C8] rounded-xl px-5 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#122620]">Placement Intelligence</h2>
                  <p className="text-[12px] text-[#5C6E68]">Eligibility score combining normalized GPA (40%) and verified skill match (60%).</p>
                </div>
                <span className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#E3F2EE] text-[#0F6B5B]">Eligibility Engine</span>
              </div>
              <QAPortal initialSubTab="placement" />
            </div>
          )}
          {activeTab === "resume" && <ResumeAnalyzerView />}
          {activeTab === "interviews" && <MockInterviewsView />}
        </main>
      </div>

      <ProfileSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

/* ── 1. DASHBOARD OVERVIEW ─────────────────────────────────────────────────── */
function DashboardView({
  onNavigate,
  onUnreadChange,
}: {
  onNavigate: (tab: StudentTab) => void;
  onUnreadChange: (count: number) => void;
}) {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await studentApi.getDashboard();
      setData(res);
      onUnreadChange(res.overview.unread_notifications);
    } catch (err) {
      setError(formatError(err, "Unable to load student dashboard."));
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#DDD6C8] border-t-[#0F6B5B] rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <EmptyState
          title="Could not load dashboard"
          description={error || "Unexpected error while retrieving your student overview."}
          action={
            <button onClick={load} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-medium">
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </button>
          }
        />
      </Card>
    );
  }

  const { student, skills, latest_resume, overview, academics, recent_attempts, upcoming_activities, recommendations } = data;
  const metaParts = [
    student.department,
    student.year ? `Year ${student.year}` : null,
    student.semester ? `Semester ${student.semester}` : null,
    student.academic_period,
  ].filter(Boolean);

  const studentDetails = [
    { label: "Full Name", value: student.full_name },
    { label: "Username", value: student.username },
    { label: "Roll Number", value: student.roll_number || "Not provided" },
    { label: "Email", value: student.email || "Not provided" },
    { label: "Phone", value: student.phone || "Not provided" },
    { label: "Department", value: student.department || "Not provided" },
    { label: "Year / Semester", value: student.year || student.semester ? `${student.year ? `Year ${student.year}` : "—"} / ${student.semester ? `Sem ${student.semester}` : "—"}` : "Not provided" },
    { label: "Academic Period", value: student.academic_period || "Not provided" },
    { label: "Career Goal", value: student.career_goal || "Not set" },
    { label: "Total Credits", value: overview.total_credits > 0 ? String(overview.total_credits) : "Not yet available" },
    { label: "Classes Attended", value: overview.total_classes_held > 0 ? `${overview.total_classes_attended} / ${overview.total_classes_held}` : "Not yet available" },
    { label: "Active Roadmap", value: overview.roadmap_goal || "Not started" },
  ];

  const kpis = [
    {
      label: "Current CGPA",
      value: overview.current_cgpa !== null ? overview.current_cgpa.toFixed(2) : "Not yet available",
      hint: overview.current_cgpa !== null ? "Scale: 10.0 (from recorded data)" : "Add academic records",
      tab: "academics" as StudentTab,
    },
    {
      label: "Attendance",
      value: overview.attendance_pct !== null ? `${overview.attendance_pct}%` : "Not yet available",
      hint: overview.attendance_pct !== null ? (overview.attendance_pct >= 75 ? "Meets 75% threshold" : "Below 75% threshold") : "Log subject attendance",
      tab: "academics" as StudentTab,
    },
    {
      label: "Placement Readiness",
      value: overview.placement_readiness !== null ? `${overview.placement_readiness}%` : "Not yet available",
      hint: "Run match in Placement Intelligence",
      tab: "placement" as StudentTab,
    },
    {
      label: "Skills & Roadmap",
      value: overview.roadmap_progress_pct !== null ? `${overview.roadmap_progress_pct}%` : `${overview.skills_count} skill${overview.skills_count === 1 ? "" : "s"}`,
      hint: overview.roadmap_total > 0 ? `${overview.roadmap_completed}/${overview.roadmap_total} milestones done` : "Generate a learning roadmap",
      tab: "roadmap" as StudentTab,
    },
  ];

  const quickModules: { id: StudentTab; title: string; desc: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "assistant", title: "AI Campus Assistant", desc: "Grounded Q&A with citations", icon: MessageSquare },
    { id: "placement", title: "Placement Intelligence", desc: "Eligibility & skill matching", icon: Briefcase },
    { id: "academics", title: "Academic Intelligence", desc: "CGPA, marks & attendance", icon: GraduationCap },
    { id: "resume", title: "AI Resume Analyzer", desc: "Local PDF parsing & alignment", icon: FileText },
    { id: "roadmap", title: "Learning Roadmap", desc: "Goal-based weekly milestones", icon: Compass },
    { id: "interviews", title: "AI Mock Interviews", desc: "Practice with rubric feedback", icon: Mic },
  ];

  const initials = (student.full_name || student.username || "S")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const filledFields = studentDetails.filter((d) => !d.value.startsWith("Not ")).length;
  const completenessPct = Math.round((filledFields / Math.max(1, studentDetails.length)) * 100);

  return (
    <div className="page-enter space-y-8">
      {/* ── Editorial Welcome Header (sits directly on canvas) ────────── */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 pb-6 border-b border-[#DDD6C8]">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-12 h-12 rounded-full bg-[#122620] text-[#F4F1EA] flex items-center justify-center text-[15px] font-semibold flex-shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <h2 className="text-[26px] font-semibold tracking-[-0.03em] text-[#122620] truncate">
              {student.full_name}
            </h2>
            <p className="text-[13px] text-[#5C6E68] truncate">
              {metaParts.length > 0 ? metaParts.join(" · ") : `@${student.username}`}
              {student.career_goal ? ` · Target: ${student.career_goal}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-end">
          <div className="hidden md:flex items-center gap-2.5 pr-2">
            <div className="text-right">
              <div className="text-[11px] font-medium text-[#6B7B75]">Profile</div>
              <div className="text-[12.5px] font-semibold tabular-nums text-[#122620]">{completenessPct}%</div>
            </div>
            <div className="w-16 h-1.5 rounded-full bg-[#E3DDD1] overflow-hidden">
              <div className="h-full rounded-full bg-[#0F6B5B] transition-all duration-500" style={{ width: `${completenessPct}%` }} />
            </div>
          </div>
          <button
            onClick={() => onNavigate("profile")}
            className="btn-ghost h-9 px-3.5 text-[12.5px]"
          >
            Edit profile
          </button>
          <button
            onClick={() => onNavigate("assistant")}
            className="btn-primary h-9 px-4 text-[12.5px]"
          >
            Ask assistant
          </button>
        </div>
      </header>

      {/* ── Open Hairline KPI Strip (no boxed cards!) ─────────────────── */}
      <section className="stagger-1 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#DDD6C8] border-b border-[#DDD6C8]">
        {kpis.map((kpi, idx) => (
          <button
            key={kpi.label}
            onClick={() => onNavigate(kpi.tab)}
            className={`text-left py-4 lg:py-2 lg:pb-6 group transition-colors hover:opacity-80 ${
              idx === 0 ? "lg:pr-8" : "lg:px-8"
            } ${idx % 2 === 1 ? "pl-6 lg:pl-8" : ""}`}
          >
            <p className="text-[12px] text-[#5C6E68] group-hover:text-[#0F6B5B] transition-colors">
              {kpi.label}
            </p>
            <p
              className={`mt-1.5 font-semibold tracking-[-0.03em] tabular-nums ${
                kpi.value === "Not yet available" ? "text-[16px] text-[#7A8C86]" : "text-[30px] text-[#122620]"
              }`}
            >
              {kpi.value}
            </p>
            <p className="text-[11.5px] text-[#6B7B75] mt-0.5 truncate">{kpi.hint}</p>
          </button>
        ))}
      </section>

      {/* ── Main 8 / 4 Workspace Split ────────────────────────────────── */}
      <div className="stagger-2 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT 8 COLS: Momentum, Graph & Academics */}
        <div className="lg:col-span-8 space-y-8 min-w-0">
          {/* Academic Progress */}
          <section className="space-y-4">
            <div className="flex items-baseline justify-between">
              <h3 className="text-[15px] font-semibold text-[#122620]">Academic progress</h3>
              <button onClick={() => onNavigate("academics")} className="text-[12.5px] font-medium text-[#0F6B5B] hover:underline">
                View records
              </button>
            </div>

            <div className="bg-white rounded-xl border border-[#DDD6C8] p-5">
              {academics.semester_trend.length > 0 ? (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={academics.semester_trend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ECE7DC" vertical={false} />
                      <XAxis dataKey="semester" tickFormatter={(v) => `Sem ${v}`} tick={{ fontSize: 12, fill: "#5C6E68" }} axisLine={false} tickLine={false} />
                      <YAxis domain={[0, 10]} tick={{ fontSize: 12, fill: "#5C6E68" }} axisLine={false} tickLine={false} />
                      <Tooltip />
                      <Line type="monotone" dataKey="gpa" stroke="#0F6B5B" strokeWidth={2.5} dot={{ r: 4, fill: "#0F6B5B" }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-[14px] font-medium text-[#122620]">No semester GPA records yet</p>
                    <p className="text-[12.5px] text-[#6B7B75] mt-0.5">Add your subject marks in Academic Intelligence to plot your trend.</p>
                  </div>
                  <button
                    onClick={() => onNavigate("academics")}
                    className="btn-ghost h-9 px-3.5 text-[12.5px] self-start sm:self-center flex-shrink-0"
                  >
                    Add marks
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Skill Graph */}
          <section className="space-y-3">
            <SkillCompetencyGraph
              skills={skills}
              careerGoal={student.career_goal}
              studentName={student.full_name}
              title={`Skill Competency Graph (${skills.length})`}
              compact
            />
          </section>

          {/* Recorded Subjects & Attendance (clean hairline tables) */}
          {(academics.subjects.length > 0 || academics.attendance.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {academics.subjects.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-[14px] font-semibold text-[#122620]">Recent subjects</h3>
                    <button onClick={() => onNavigate("academics")} className="text-[12px] text-[#0F6B5B] hover:underline">Manage</button>
                  </div>
                  <div className="overflow-x-auto bg-white rounded-xl border border-[#DDD6C8] px-4 py-1">
                    <table className="w-full text-[12.5px]">
                      <thead>
                        <tr className="border-b border-[#ECE7DC] text-left text-[#6B7B75]">
                          <th className="py-2 pr-2 font-medium">Subject</th>
                          <th className="py-2 pr-2 font-medium">Int</th>
                          <th className="py-2 font-medium text-right">GP</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0EBE1]">
                        {academics.subjects.map((r) => (
                          <tr key={r.id} className="row-interactive">
                            <td className="py-2.5 pr-2 font-medium text-[#122620]">{r.subject_name}</td>
                            <td className="py-2.5 pr-2 tabular-nums text-[#5C6E68]">{r.internal_marks ?? "—"}</td>
                            <td className="py-2.5 tabular-nums font-semibold text-right text-[#122620]">{r.grade_point ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {academics.attendance.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-[14px] font-semibold text-[#122620]">Attendance</h3>
                    <button onClick={() => onNavigate("academics")} className="text-[12px] text-[#0F6B5B] hover:underline">Manage</button>
                  </div>
                  <div className="bg-white rounded-xl border border-[#DDD6C8] p-4 space-y-3">
                    {academics.attendance.map((a) => (
                      <div key={a.id} className="text-[12.5px]">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-medium text-[#122620] truncate pr-2">{a.subject_name}</span>
                          <span className={`tabular-nums font-semibold flex-shrink-0 ${a.attendance_pct >= 75 ? "text-[#0B5D40]" : "text-[#962626]"}`}>
                            {a.attendance_pct}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#ECE7DC] overflow-hidden">
                          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, a.attendance_pct)}%`, background: a.attendance_pct >= 75 ? "#0F6B5B" : "#B4690E" }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {recent_attempts.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-baseline justify-between">
                <h3 className="text-[14px] font-semibold text-[#122620]">Recent mock interviews</h3>
                <button onClick={() => onNavigate("interviews")} className="text-[12px] text-[#0F6B5B] hover:underline">Practice</button>
              </div>
              <div className="bg-white rounded-xl border border-[#DDD6C8] divide-y divide-[#ECE7DC]">
                {recent_attempts.map((a) => (
                  <div key={a.id} className="px-4 py-3 flex items-center justify-between gap-3 text-[12.5px] row-interactive">
                    <div className="min-w-0">
                      <span className="text-[10.5px] font-semibold uppercase text-[#0F6B5B] mr-2">{a.category}</span>
                      <span className="font-medium text-[#122620]">{a.question_text}</span>
                    </div>
                    <span className="tabular-nums font-semibold text-[#122620] flex-shrink-0">{a.rubric_score}/{a.max_score}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* RIGHT 4 COLS: Quiet Contextual Rail */}
        <aside className="lg:col-span-4 space-y-7 lg:border-l lg:border-[#DDD6C8] lg:pl-7">
          {/* Next Steps */}
          <section className="space-y-3">
            <h3 className="text-[13px] font-semibold text-[#122620]">Next steps</h3>
            {recommendations.length > 0 ? (
              <div className="divide-y divide-[#E5DFD3] border-t border-b border-[#E5DFD3]">
                {recommendations.map((rec, idx) => (
                  <button
                    key={`${rec.type}-${idx}`}
                    onClick={() => onNavigate(rec.action_tab as StudentTab)}
                    className="w-full py-3 text-left flex items-start justify-between gap-3 group"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[#122620] group-hover:text-[#0F6B5B] transition-colors">{rec.title}</p>
                      <p className="text-[12px] text-[#6B7B75] mt-0.5 leading-snug">{rec.reason}</p>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[#8A9994] group-hover:text-[#0F6B5B] group-hover:translate-x-0.5 transition-all flex-shrink-0 mt-1" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-[#6B7B75]">You're all caught up.</p>
            )}
          </section>

          {/* Readiness Snapshot */}
          <section className="space-y-2.5">
            <h3 className="text-[13px] font-semibold text-[#122620]">Readiness</h3>
            <div className="divide-y divide-[#E5DFD3] text-[13px]">
              <div className="py-2.5 flex justify-between">
                <span className="text-[#5C6E68]">Resume</span>
                <span className="font-medium text-[#122620]">{overview.resume_uploaded ? `${overview.resume_count} uploaded` : "Missing"}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#5C6E68]">Skills</span>
                <span className="font-medium tabular-nums text-[#122620]">{overview.skills_count}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#5C6E68]">Roadmap</span>
                <span className="font-medium tabular-nums text-[#122620]">{overview.roadmap_progress_pct !== null ? `${overview.roadmap_progress_pct}%` : "Not started"}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#5C6E68]">Mock interviews</span>
                <span className="font-medium tabular-nums text-[#122620]">{overview.interview_attempts > 0 ? `${overview.interview_attempts} (${overview.avg_interview_score})` : "0"}</span>
              </div>
            </div>
            {latest_resume && (
              <button
                onClick={() => onNavigate("resume")}
                className="w-full text-left pt-2 text-[12px] text-[#0F6B5B] hover:underline truncate block"
              >
                Latest: {latest_resume.original_filename}
              </button>
            )}
          </section>

          {/* Upcoming */}
          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <h3 className="text-[13px] font-semibold text-[#122620]">Updates</h3>
              <button onClick={() => onNavigate("notifications")} className="text-[12px] text-[#0F6B5B] hover:underline">All</button>
            </div>
            {upcoming_activities.length > 0 ? (
              <div className="divide-y divide-[#E5DFD3]">
                {upcoming_activities.map((n) => (
                  <div key={n.id} className="py-2.5 text-[12.5px]">
                    <p className="font-medium text-[#122620]">{n.title}</p>
                    <p className="text-[12px] text-[#6B7B75] mt-0.5 line-clamp-2">{n.message}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-[#6B7B75]">No new updates.</p>
            )}
          </section>
        </aside>
      </div>

      {/* ── Compact Quick Launch Strip ────────────────────────────────── */}
      <section className="stagger-3 pt-4 border-t border-[#DDD6C8]">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7A8C86]">Jump to</span>
          {quickModules.map((m) => (
            <button
              key={m.id}
              onClick={() => onNavigate(m.id)}
              className="font-medium text-[#3E524C] hover:text-[#0F6B5B] transition-colors inline-flex items-center gap-1.5"
            >
              <span>{m.title}</span>
              <ArrowRight className="w-3 h-3 opacity-45" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ── 2. MY PROFILE ─────────────────────────────────────────────────────────── */
function ProfileView({ onOpenAccountSettings }: { onOpenAccountSettings: () => void }) {
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    department: "",
    phone: "",
    roll_number: "",
    year: "",
    semester: "",
    academic_period: "",
    current_cgpa: "",
    career_goal: "",
    leetcode_username: "",
    bio: "",
  });
  const [lcStats, setLcStats] = useState<LeetCodeStats | null>(null);
  const [lcLoading, setLcLoading] = useState(false);
  const [newSkill, setNewSkill] = useState("");
  const [newProf, setNewProf] = useState<"beginner" | "intermediate" | "advanced">("intermediate");

  const loadLeetCode = useCallback(async (refresh = false) => {
    setLcLoading(true);
    try {
      const data = await studentApi.getMyLeetCode(refresh);
      setLcStats(data);
    } catch {
      setLcStats({ found: false, linked: true, username: null, error: "Could not load live LeetCode data right now." });
    } finally {
      setLcLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = await studentApi.getProfile();
      setProfile(p);
      setForm({
        full_name: p.full_name || "",
        department: p.department || "",
        phone: p.phone || "",
        roll_number: p.roll_number || "",
        year: p.year ? String(p.year) : "",
        semester: p.semester ? String(p.semester) : "",
        academic_period: p.academic_period || "",
        current_cgpa: p.current_cgpa !== null && p.current_cgpa !== undefined ? String(p.current_cgpa) : "",
        career_goal: p.career_goal || "",
        leetcode_username: p.leetcode_username || "",
        bio: p.bio || "",
      });
      if (p.leetcode_username) {
        loadLeetCode(false);
      } else {
        setLcStats({ linked: false, found: false, username: null });
      }
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Failed to load profile.") });
    } finally {
      setLoading(false);
    }
  }, [loadLeetCode]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const updated = await studentApi.updateProfile({
        full_name: form.full_name || null,
        department: form.department || null,
        phone: form.phone || null,
        roll_number: form.roll_number || null,
        year: form.year ? Number(form.year) : null,
        semester: form.semester ? Number(form.semester) : null,
        academic_period: form.academic_period || null,
        current_cgpa: form.current_cgpa ? Number(form.current_cgpa) : null,
        career_goal: form.career_goal || null,
        leetcode_username: form.leetcode_username.trim() || "",
        bio: form.bio || null,
      });
      setProfile(updated);
      setForm((prev) => ({ ...prev, leetcode_username: updated.leetcode_username || "" }));
      if (updated.leetcode_username) {
        loadLeetCode(true);
      } else {
        setLcStats({ linked: false, found: false, username: null });
      }
      setBanner({ type: "success", text: "Profile updated successfully." });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Failed to update profile.") });
    } finally {
      setSaving(false);
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkill.trim()) return;
    try {
      await studentApi.upsertSkill(newSkill.trim(), newProf);
      setNewSkill("");
      await load();
      setBanner({ type: "success", text: "Skill saved." });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Could not add skill.") });
    }
  };

  const handleRemoveSkill = async (id: string) => {
    try {
      await studentApi.deleteSkill(id);
      await load();
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Could not remove skill.") });
    }
  };

  if (loading) return <div className="py-12 text-center text-[13px] text-[#5C6E68]">Loading profile…</div>;

  const initials = (profile?.full_name || profile?.username || "S")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="page-enter space-y-10">
      <StatusBanner banner={banner} onClose={() => setBanner(null)} />

      {/* ── Clean Identity Header ─────────────────────────────────────── */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#DDD6C8]">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-full bg-[#122620] text-[#F4F1EA] flex items-center justify-center text-[18px] font-semibold flex-shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <h2 className="text-[24px] font-semibold tracking-[-0.025em] text-[#122620] truncate">
              {profile?.full_name || profile?.username}
            </h2>
            <p className="text-[13px] text-[#5C6E68] truncate">
              @{profile?.username}
              {profile?.email ? ` · ${profile.email}` : ""}
              {profile?.department ? ` · ${profile.department}` : ""}
            </p>
          </div>
        </div>
        <button
          onClick={onOpenAccountSettings}
          className="btn-ghost h-9 px-3.5 text-[12.5px] self-start sm:self-center flex-shrink-0"
        >
          <Settings className="w-3.5 h-3.5" /> Password & sessions
        </button>
      </header>

      {/* ── Section 1: Personal & Academic Details (Settings 2-col) ──── */}
      <section className="stagger-1 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pb-10 border-b border-[#DDD6C8]">
        <div className="lg:col-span-4 space-y-1">
          <h3 className="text-[15px] font-semibold text-[#122620]">Personal & academic</h3>
          <p className="text-[13px] text-[#6B7B75] leading-relaxed">
            Your core campus identity used across attendance, placement eligibility, and faculty mentorship.
          </p>
        </div>

        <form onSubmit={handleSave} className="lg:col-span-8 bg-white rounded-xl border border-[#DDD6C8] p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { key: "full_name", label: "Full name", type: "text" },
              { key: "department", label: "Department", type: "text" },
              { key: "roll_number", label: "Roll number", type: "text" },
              { key: "phone", label: "Phone", type: "text" },
              { key: "year", label: "Year (1–6)", type: "number" },
              { key: "semester", label: "Semester (1–12)", type: "number" },
              { key: "academic_period", label: "Academic period", type: "text" },
              { key: "current_cgpa", label: "Current CGPA (0–10)", type: "number" },
            ].map((f) => (
              <label key={f.key} className="block">
                <span className="text-[12px] font-medium text-[#3E524C]">{f.label}</span>
                <input
                  type={f.type}
                  step={f.key === "current_cgpa" ? "0.01" : undefined}
                  value={form[f.key as keyof typeof form]}
                  onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  className="input-field mt-1.5 h-10"
                />
              </label>
            ))}

            <label className="block">
              <span className="text-[12px] font-medium text-[#3E524C]">Career goal</span>
              <input
                type="text"
                value={form.career_goal}
                onChange={(e) => setForm((prev) => ({ ...prev, career_goal: e.target.value }))}
                placeholder="Software Engineer"
                className="input-field mt-1.5 h-10"
              />
            </label>
            <label className="block">
              <span className="text-[12px] font-medium text-[#3E524C]">LeetCode username or URL</span>
              <input
                type="text"
                value={form.leetcode_username}
                onChange={(e) => setForm((prev) => ({ ...prev, leetcode_username: e.target.value }))}
                placeholder="leetcode.com/u/username/"
                className="input-field mt-1.5 h-10"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="text-[12px] font-medium text-[#3E524C]">Bio</span>
              <textarea
                rows={2}
                value={form.bio}
                onChange={(e) => setForm((prev) => ({ ...prev, bio: e.target.value }))}
                className="input-field mt-1.5"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-[#ECE8E1] flex justify-end">
            <button type="submit" disabled={saving} className="btn-primary h-9 px-5 text-[13px]">
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </section>

      {/* ── Section 2: Live LeetCode Profile (Settings 2-col) ─────────── */}
      <section className="stagger-2 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pb-10 border-b border-[#DDD6C8]">
        <div className="lg:col-span-4 space-y-2">
          <h3 className="text-[15px] font-semibold text-[#122620]">LeetCode coding profile</h3>
          <p className="text-[13px] text-[#6B7B75] leading-relaxed">
            {profile?.leetcode_username
              ? `Live stats synced for @${profile.leetcode_username}. Ask the assistant about your progress anytime.`
              : "Link your LeetCode handle above to track solved problems, contest rating, and submissions."}
          </p>
          {profile?.leetcode_username && (
            <div className="flex items-center gap-3 pt-1 text-[12.5px]">
              <button
                type="button"
                onClick={() => loadLeetCode(true)}
                disabled={lcLoading}
                className="inline-flex items-center gap-1.5 font-medium text-[#0F6B5B] hover:underline disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${lcLoading ? "animate-spin" : ""}`} />
                {lcLoading ? "Syncing…" : "Refresh stats"}
              </button>
              {lcStats?.profile_url && (
                <a
                  href={lcStats.profile_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#5C6E68] hover:text-[#122620]"
                >
                  Open <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white rounded-xl border border-[#DDD6C8] p-6">
          {!profile?.leetcode_username ? (
            <div className="flex items-center gap-3 text-[13px] text-[#5C6E68]">
              <Code2 className="w-5 h-5 text-[#0F6B5B] flex-shrink-0" />
              <span>Add your LeetCode username in the form above and click <strong className="text-[#122620]">Save changes</strong>.</span>
            </div>
          ) : lcLoading && !lcStats?.found ? (
            <div className="py-6 text-center text-[13px] text-[#5C6E68]">Syncing live LeetCode profile…</div>
          ) : !lcStats?.found ? (
            <div className="text-[13px] text-[#962626]">
              {lcStats?.error || `Could not find LeetCode user "${profile.leetcode_username}".`}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#ECE7DC]">
                <div className="pb-3 sm:pb-0 sm:pr-4">
                  <div className="text-[11.5px] text-[#6B7B75]">Solved</div>
                  <div className="mt-1 text-[24px] font-semibold tabular-nums text-[#122620]">{lcStats.total_solved ?? 0}</div>
                </div>
                <div className="pb-3 sm:pb-0 pl-4 sm:px-4">
                  <div className="text-[11.5px] text-[#6B7B75]">Global rank</div>
                  <div className="mt-1 text-[18px] font-semibold tabular-nums text-[#122620]">{lcStats.ranking ? `#${lcStats.ranking.toLocaleString()}` : "—"}</div>
                </div>
                <div className="pt-3 sm:pt-0 sm:px-4">
                  <div className="text-[11.5px] text-[#6B7B75]">Contest rating</div>
                  <div className="mt-1 text-[18px] font-semibold tabular-nums text-[#0F6B5B]">{lcStats.contest_rating || "Unrated"}</div>
                </div>
                <div className="pt-3 sm:pt-0 pl-4 sm:pl-4">
                  <div className="text-[11.5px] text-[#6B7B75]">Acceptance</div>
                  <div className="mt-1 text-[18px] font-semibold tabular-nums text-[#122620]">{lcStats.acceptance_rate ? `${lcStats.acceptance_rate}%` : "—"}</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-4 text-[12px] font-medium">
                  <span className="text-[#0B5D40]">Easy {lcStats.easy_solved ?? 0}</span>
                  <span className="text-[#8A4F07]">Medium {lcStats.medium_solved ?? 0}</span>
                  <span className="text-[#962626]">Hard {lcStats.hard_solved ?? 0}</span>
                  {lcStats.top_percentage && <span className="text-[#6B7B75]">Top {lcStats.top_percentage}%</span>}
                </div>
                <div className="w-full h-2 rounded-full bg-[#ECE7DC] overflow-hidden flex">
                  {(() => {
                    const tot = Math.max(1, lcStats.total_solved ?? 0);
                    return (
                      <>
                        <div style={{ width: `${((lcStats.easy_solved ?? 0) / tot) * 100}%`, background: "#0F6B5B" }} />
                        <div style={{ width: `${((lcStats.medium_solved ?? 0) / tot) * 100}%`, background: "#B4690E" }} />
                        <div style={{ width: `${((lcStats.hard_solved ?? 0) / tot) * 100}%`, background: "#B43434" }} />
                      </>
                    );
                  })()}
                </div>
              </div>

              {lcStats.recent_submissions && lcStats.recent_submissions.length > 0 && (
                <div className="divide-y divide-[#ECE7DC] border-t border-[#ECE7DC]">
                  {lcStats.recent_submissions.slice(0, 4).map((sub, i) => (
                    <a
                      key={i}
                      href={sub.url || "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="py-2.5 flex items-center justify-between gap-2 text-[12.5px] text-[#122620] hover:text-[#0F6B5B] transition-colors"
                    >
                      <span className="truncate">{sub.title}</span>
                      <ExternalLink className="w-3 h-3 text-[#8A9994] flex-shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── Section 3: Skills (Settings 2-col) ────────────────────────── */}
      <section className="stagger-3 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 space-y-1">
          <h3 className="text-[15px] font-semibold text-[#122620]">Skills</h3>
          <p className="text-[13px] text-[#6B7B75] leading-relaxed">
            Powers your personalized roadmap, placement matching, and competency graph.
          </p>
        </div>

        <div className="lg:col-span-8 bg-white rounded-xl border border-[#DDD6C8] p-6 space-y-5">
          <form onSubmit={handleAddSkill} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newSkill}
              onChange={(e) => setNewSkill(e.target.value)}
              placeholder="Add a skill (Python, SQL, React)"
              className="input-field h-10 flex-1"
            />
            <select
              value={newProf}
              onChange={(e) => setNewProf(e.target.value as "beginner" | "intermediate" | "advanced")}
              className="input-field h-10 sm:w-40"
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
            <button type="submit" className="btn-primary h-10 px-4 text-[13px] justify-center">
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </form>

          {profile?.skills && profile.skills.length > 0 ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {profile.skills.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F4F1EA] text-[12.5px]">
                    <span className="font-medium text-[#122620]">{s.skill_name}</span>
                    <span className="text-[11px] text-[#6B7B75] capitalize">{s.proficiency}</span>
                    <button onClick={() => handleRemoveSkill(s.id)} className="text-[#7A8C86] hover:text-[#962626]" aria-label={`Remove ${s.skill_name}`}>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="pt-4 border-t border-[#ECE7DC]">
                <SkillCompetencyGraph
                  skills={profile.skills}
                  careerGoal={profile.career_goal}
                  studentName={profile.full_name || profile.username}
                  onRemoveSkill={handleRemoveSkill}
                />
              </div>
            </div>
          ) : (
            <p className="text-[13px] text-[#7A8C86]">No skills added yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}

/* ── 3. NOTIFICATIONS ──────────────────────────────────────────────────────── */
function NotificationsView({ onUnreadChange }: { onUnreadChange: (count: number) => void }) {
  const [items, setItems] = useState<StudentNotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await studentApi.getNotifications(30, 0);
      setItems(res.items);
      onUnreadChange(res.unread_count);
    } catch (err) {
      setError(formatError(err, "Unable to load notifications."));
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id: string) => {
    await studentApi.markNotificationRead(id);
    await load();
  };

  return (
    <Card title="Notifications" subtitle="Academic deadlines, assessments, interviews, and campus notices">
      {loading ? (
        <p className="text-[13px] text-[#5C6E68] py-8 text-center">Loading notifications…</p>
      ) : error ? (
        <EmptyState title="Error loading notifications" description={error} />
      ) : items.length === 0 ? (
        <EmptyState title="No notifications yet" description="You will see academic deadlines, mock interview reminders, and placement notices here when created." />
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <div
              key={n.id}
              className="p-4 rounded-lg border flex items-start justify-between gap-3"
              style={{
                borderColor: n.is_read ? "#E5DFD3" : "#0F6B5B",
                background: n.is_read ? "#FFFFFF" : "#F3FAF8",
              }}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-[#122620]">{n.title}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-[#E3F2EE] text-[#0F6B5B]">
                    {n.category}
                  </span>
                </div>
                <p className="text-[12.5px] text-[#5C6E68] mt-1">{n.message}</p>
                {n.due_date && (
                  <p className="text-[11px] text-[#6B7B75] mt-1">Due: {new Date(n.due_date).toLocaleDateString()}</p>
                )}
              </div>
              {!n.is_read && (
                <button
                  onClick={() => markRead(n.id)}
                  className="text-[12px] font-medium text-[#0F6B5B] hover:underline flex-shrink-0"
                >
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ── 4. ACADEMIC INTELLIGENCE ──────────────────────────────────────────────── */
function AcademicsView() {
  const [data, setData] = useState<AcademicsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [recForm, setRecForm] = useState({ semester: "1", subject_code: "", subject_name: "", credits: "3", internal_marks: "", external_marks: "", grade_point: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await studentApi.getAcademics());
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Failed to load academic records.") });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submitRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      await studentApi.upsertAcademicRecord({
        semester: Number(recForm.semester),
        subject_code: recForm.subject_code,
        subject_name: recForm.subject_name,
        credits: Number(recForm.credits),
        internal_marks: recForm.internal_marks ? Number(recForm.internal_marks) : null,
        external_marks: recForm.external_marks ? Number(recForm.external_marks) : null,
        grade_point: recForm.grade_point ? Number(recForm.grade_point) : null,
      });
      setRecForm((p) => ({ ...p, subject_code: "", subject_name: "", internal_marks: "", external_marks: "", grade_point: "" }));
      await load();
      setBanner({ type: "success", text: "Academic record saved (labeled student-entered)." });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Could not save academic record.") });
    }
  };

  const deleteRec = async (id: string) => {
    await studentApi.deleteAcademicRecord(id);
    await load();
  };

  if (loading) return <div className="py-12 text-center text-[13px] text-[#5C6E68]">Loading academic analytics…</div>;

  const summary = data?.summary;
  return (
    <div className="space-y-5">
      <StatusBanner banner={banner} onClose={() => setBanner(null)} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <p className="text-[12px] text-[#5C6E68]">Current CGPA</p>
          <p className="text-[24px] font-semibold text-[#122620] mt-1">
            {summary?.current_cgpa !== null && summary?.current_cgpa !== undefined ? summary.current_cgpa.toFixed(2) : "Not yet available"}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#5C6E68]">Overall Attendance</p>
          <p className="text-[24px] font-semibold text-[#122620] mt-1">
            {summary?.attendance_pct !== null && summary?.attendance_pct !== undefined ? `${summary.attendance_pct}%` : "Not yet available"}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#5C6E68]">Recorded Credits</p>
          <p className="text-[24px] font-semibold text-[#122620] mt-1">{summary?.total_credits ?? 0}</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card title="Semester-wise GPA Trend" subtitle="Weighted by subject credits">
          {summary && summary.semester_trend.length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={summary.semester_trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                  <XAxis dataKey="semester" tickFormatter={(v) => `Sem ${v}`} tick={{ fontSize: 12, fill: "#5C6E68" }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 12, fill: "#5C6E68" }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="gpa" stroke="#0F6B5B" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="Not enough data" description="Add subject grade points below to plot your semester GPA trend." />
          )}
        </Card>

        <Card title="Subject-wise Internal Marks" subtitle="Recorded internal assessment scores">
          {data && data.records.some((r) => r.internal_marks !== null) ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.records.filter((r) => r.internal_marks !== null)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                  <XAxis dataKey="subject_code" tick={{ fontSize: 11, fill: "#5C6E68" }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "#5C6E68" }} />
                  <Tooltip />
                  <Bar dataKey="internal_marks" fill="#0F6B5B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No internal marks yet" description="Log subject internal marks below to compare performance." />
          )}
        </Card>
      </div>

      {/* Add Academic Record */}
      <Card title="Add / Update Subject Record" subtitle="Records entered here are tagged as student-entered until official import is enabled.">
        <form onSubmit={submitRecord} className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <input required type="number" min={1} max={12} placeholder="Semester" value={recForm.semester} onChange={(e) => setRecForm((p) => ({ ...p, semester: e.target.value }))} className="px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]" />
          <input required placeholder="Subject code (CS301)" value={recForm.subject_code} onChange={(e) => setRecForm((p) => ({ ...p, subject_code: e.target.value }))} className="px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]" />
          <input required placeholder="Subject Name" value={recForm.subject_name} onChange={(e) => setRecForm((p) => ({ ...p, subject_name: e.target.value }))} className="px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] col-span-2" />
          <input required type="number" step="0.5" min={0.5} max={20} placeholder="Credits" value={recForm.credits} onChange={(e) => setRecForm((p) => ({ ...p, credits: e.target.value }))} className="px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]" />
          <input type="number" step="0.1" min={0} max={100} placeholder="Internal Marks" value={recForm.internal_marks} onChange={(e) => setRecForm((p) => ({ ...p, internal_marks: e.target.value }))} className="px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]" />
          <input type="number" step="0.1" min={0} max={100} placeholder="External Marks" value={recForm.external_marks} onChange={(e) => setRecForm((p) => ({ ...p, external_marks: e.target.value }))} className="px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]" />
          <input type="number" step="0.1" min={0} max={10} placeholder="Grade Point (0-10)" value={recForm.grade_point} onChange={(e) => setRecForm((p) => ({ ...p, grade_point: e.target.value }))} className="px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]" />
          <div className="col-span-2 sm:col-span-4">
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-medium hover:bg-[#0B5346]">
              Save subject record
            </button>
          </div>
        </form>

        {data && data.records.length > 0 && (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="border-b border-[#DDD6C8] text-left text-[#5C6E68]">
                  <th className="py-2 pr-3">Sem</th>
                  <th className="py-2 pr-3">Subject</th>
                  <th className="py-2 pr-3">Credits</th>
                  <th className="py-2 pr-3">Internal</th>
                  <th className="py-2 pr-3">External</th>
                  <th className="py-2 pr-3">GP</th>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {data.records.map((r) => (
                  <tr key={r.id} className="border-b border-[#EFEAE0]">
                    <td className="py-2.5 pr-3">{r.semester}</td>
                    <td className="py-2.5 pr-3 font-medium text-[#122620]">{r.subject_code} — {r.subject_name}</td>
                    <td className="py-2.5 pr-3">{r.credits}</td>
                    <td className="py-2.5 pr-3">{r.internal_marks ?? "—"}</td>
                    <td className="py-2.5 pr-3">{r.external_marks ?? "—"}</td>
                    <td className="py-2.5 pr-3 font-medium">{r.grade_point ?? "—"}</td>
                    <td className="py-2.5 pr-3 text-[11px] text-[#6B7B75]">{r.entry_source.replace("_", " ")}</td>
                    <td className="py-2.5 text-right">
                      <button onClick={() => deleteRec(r.id)} className="text-[#6B7B75] hover:text-[#962626]" aria-label="Delete record">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Attendance (Read-only for students — marked by faculty) */}
      <Card
        title="Attendance Details"
        subtitle="Marked by faculty — students have read-only access to view attendance records."
      >
        {data && data.attendance.length > 0 ? (
          <div className="space-y-2.5">
            {data.attendance.map((a) => (
              <div key={a.id} className="p-3 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4]">
                <div className="flex items-center justify-between text-[13px] mb-1.5">
                  <span className="font-medium text-[#122620]">
                    Sem {a.semester} · {a.subject_name}
                    <span className="ml-2 text-[10.5px] font-medium text-[#0F6B5B]">({a.entry_source.replace("_", " ")})</span>
                  </span>
                  <span className={`font-semibold ${a.attendance_pct >= 75 ? "text-[#0B5D40]" : "text-[#962626]"}`}>
                    {a.attendance_pct}% ({a.classes_attended}/{a.classes_held})
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#E5DFD3] overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${Math.min(100, a.attendance_pct)}%`, background: a.attendance_pct >= 75 ? "#0F6B5B" : "#B4690E" }} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="No attendance records yet" description="No attendance has been marked by faculty for your account yet." />
        )}
      </Card>
    </div>
  );
}

/* ── 5. AI RESUME ANALYZER ─────────────────────────────────────────────────── */
function ResumeAnalyzerView() {
  const [resumes, setResumes] = useState<StudentResumeItem[]>([]);
  const [companies, setCompanies] = useState<PlacementCompanyOption[]>([]);
  const [selectedResume, setSelectedResume] = useState<string>("");
  const [selectedCompany, setSelectedCompany] = useState<string>("");
  const [jobDesc, setJobDesc] = useState("");
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [rList, cList] = await Promise.all([studentApi.getResumes(), studentApi.getCompanies()]);
      setResumes(rList);
      setCompanies(cList);
      if (rList.length > 0 && !selectedResume) setSelectedResume(rList[0].id);
      if (cList.length > 0 && !selectedCompany) setSelectedCompany(cList[0].id);
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Unable to load resumes.") });
    }
  }, [selectedResume, selectedCompany]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setBanner({ type: "error", text: "Please select a PDF file (.pdf)." });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setBanner({ type: "error", text: "File exceeds the 5 MB limit." });
      return;
    }
    setUploading(true);
    setBanner(null);
    try {
      const created = await studentApi.uploadResume(file);
      setSelectedResume(created.id);
      await load();
      setBanner({
        type: "success",
        text: created.text_extracted
          ? "Resume uploaded and parsed locally."
          : "Resume uploaded, but selectable text could not be extracted from this PDF.",
      });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Upload failed.") });
    } finally {
      setUploading(false);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedResume) return;
    setAnalyzing(true);
    setBanner(null);
    try {
      await studentApi.analyzeResume(selectedResume, {
        company_id: selectedCompany || undefined,
        job_description: jobDesc.trim() || undefined,
      });
      await load();
      setBanner({ type: "success", text: "Local keyword alignment analysis completed." });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Analysis failed.") });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDelete = async (id: string) => {
    await studentApi.deleteResume(id);
    if (selectedResume === id) setSelectedResume("");
    await load();
  };

  const active = resumes.find((r) => r.id === selectedResume) || resumes[0];
  const [placementTarget, setPlacementTarget] = useState("");
  const [savingPlacement, setSavingPlacement] = useState(false);
  const [syncingSkills, setSyncingSkills] = useState(false);

  const handleSaveForPlacement = async () => {
    if (!active) return;
    setSavingPlacement(true);
    try {
      const targetName =
        placementTarget.trim() ||
        (selectedCompany ? companies.find((c) => c.id === selectedCompany)?.name : "") ||
        active.last_analysis?.target ||
        "Upcoming Campus Placement";
      await studentApi.saveResumeForPlacement(active.id, targetName, true);
      await load();
      setBanner({ type: "success", text: `Saved "${active.original_filename}" for faculty upcoming placement review (${targetName}).` });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Could not save resume for placement.") });
    } finally {
      setSavingPlacement(false);
    }
  };

  const handleSyncSkills = async () => {
    if (!active) return;
    setSyncingSkills(true);
    try {
      const res = await studentApi.syncResumeSkills(active.id);
      setBanner({
        type: "success",
        text: res.added_count > 0
          ? `Synced ${res.added_count} new skill(s) (${res.added_skills.join(", ")}) to your Profile & Placement Match!`
          : "All detected resume skills are already in your Profile.",
      });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Could not sync skills.") });
    } finally {
      setSyncingSkills(false);
    }
  };

  return (
    <div className="space-y-5">
      <StatusBanner banner={banner} onClose={() => setBanner(null)} />
      <Card
        title="Upload PDF Resume"
        subtitle="Processed strictly locally (PDF only, max 5 MB). No external AI services are called."
        action={
          <label className="cursor-pointer inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-medium hover:bg-[#0B5346]">
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? "Uploading…" : "Upload PDF"}</span>
            <input type="file" accept=".pdf,application/pdf" onChange={handleUpload} className="hidden" disabled={uploading} />
          </label>
        }
      >
        {resumes.length === 0 ? (
          <EmptyState title="No resumes uploaded" description="Upload a selectable-text PDF resume to extract education, skills, and missing sections locally." />
        ) : (
          <div className="space-y-2">
            {resumes.map((r) => (
              <div
                key={r.id}
                onClick={() => setSelectedResume(r.id)}
                className="cursor-pointer p-3.5 rounded-lg border flex items-center justify-between gap-3"
                style={{
                  borderColor: active?.id === r.id ? "#0F6B5B" : "#E5DFD3",
                  background: active?.id === r.id ? "#F3FAF8" : "#FAF8F4",
                }}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[13px] font-semibold text-[#122620] truncate">{r.original_filename}</p>
                    {r.is_placement_ready && (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#E3F4ED] text-[#0B5D40] border border-[#B7DEC9]">
                        ✓ Saved for Placement{r.placement_target ? ` · ${r.placement_target}` : ""}
                      </span>
                    )}
                    {r.last_analysis && (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#E3F2EE] text-[#0F6B5B]">
                        ATS {r.last_analysis.ats_score ?? r.last_analysis.keyword_coverage_pct}/100
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-[#5C6E68]">
                    {(r.size_bytes / 1024).toFixed(1)} KB · {r.extracted_skills.length} skills extracted · {r.text_extracted ? "Text parsed" : "No selectable text"}
                  </p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(r.id);
                  }}
                  className="text-[#6B7B75] hover:text-[#962626] p-1"
                  aria-label="Delete resume"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {active && (
        <div className="space-y-5">
          {/* Save for Faculty Placement Check Bar */}
          <Card
            title="Share & Save for Faculty Placement Check"
            subtitle="Mark this resume as your official version so faculty mentors can verify it for upcoming campus placements"
            action={
              active.is_placement_ready ? (
                <span className="px-3 py-1 rounded-full text-[11.5px] font-semibold bg-[#E3F4ED] text-[#0B5D40] border border-[#B7DEC9]">
                  ✓ Shared with Faculty
                </span>
              ) : null
            }
          >
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                placeholder="Upcoming placement target (e.g., SDE Intern, TCS Digital, Full-Stack)"
                value={placementTarget}
                onChange={(e) => setPlacementTarget(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
              />
              <button
                type="button"
                onClick={handleSaveForPlacement}
                disabled={savingPlacement}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-medium hover:bg-[#0B5346] disabled:opacity-60 whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                {savingPlacement ? "Saving…" : active.is_placement_ready ? "Update Placement Resume" : "Save for Faculty Placement"}
              </button>
            </div>
            {active.is_placement_ready && active.shared_with_faculty_at && (
              <p className="text-[11.5px] text-[#0B5D40] mt-2">
                Saved for <strong>{active.placement_target || "Upcoming Campus Placement"}</strong> on {new Date(active.shared_with_faculty_at).toLocaleString()}.
              </p>
            )}
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card
              title="Extracted Profile Details"
              subtitle="Parsed locally from your selected resume"
              action={
                active.extracted_skills.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleSyncSkills}
                    disabled={syncingSkills}
                    className="px-3 py-1 rounded-lg border border-[#0F6B5B] text-[#0F6B5B] hover:bg-[#E3F2EE] text-[11.5px] font-medium"
                  >
                    {syncingSkills ? "Syncing…" : "Sync Skills to Profile"}
                  </button>
                ) : null
              }
            >
            <div className="space-y-4 text-[12.5px]">
              <div>
                <p className="font-semibold text-[#122620] mb-1.5">Detected Skills</p>
                {active.extracted_skills.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {active.extracted_skills.map((sk) => (
                      <span key={sk} className="px-2.5 py-1 rounded-md bg-[#E3F2EE] text-[#0F6B5B] font-medium">{sk}</span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[#6B7B75]">No skills detected.</p>
                )}
              </div>
              <div>
                <p className="font-semibold text-[#122620] mb-1.5">Education Lines</p>
                {active.extracted_education.length > 0 ? (
                  <ul className="list-disc pl-5 space-y-1 text-[#3E524C]">
                    {active.extracted_education.map((ed, i) => <li key={i}>{ed}</li>)}
                  </ul>
                ) : (
                  <p className="text-[#6B7B75]">No education lines detected.</p>
                )}
              </div>
              <div>
                <p className="font-semibold text-[#122620] mb-1.5">Missing Standard Sections</p>
                {active.missing_sections.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {active.missing_sections.map((sec) => (
                      <span key={sec} className="px-2.5 py-1 rounded-md bg-[#FDF2DF] text-[#8A4F07] font-medium">{sec}</span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[#0B5D40] font-medium">All standard sections detected.</p>
                )}
              </div>
            </div>
          </Card>

          <Card title="Real-Time ATS Score Analyzer" subtitle="Weighted 5-dimension evaluation: Keywords, Structure, Impact, Technical Depth & Formatting">
            <div className="space-y-3">
              <label className="block">
                <span className="text-[12px] font-medium text-[#3E524C]">Target Company (optional)</span>
                <select
                  value={selectedCompany}
                  onChange={(e) => setSelectedCompany(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
                >
                  <option value="">Auto (Use my career goal / pasted JD)</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} — {c.target_role}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[12px] font-medium text-[#3E524C]">Paste Job Description (optional)</span>
                <textarea
                  rows={3}
                  value={jobDesc}
                  onChange={(e) => setJobDesc(e.target.value)}
                  placeholder="Paste role requirements to benchmark your exact ATS match…"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]"
                />
              </label>
              <button
                onClick={handleAnalyze}
                disabled={analyzing}
                className="w-full py-2.5 rounded-lg bg-[#122620] hover:bg-[#0F6B5B] transition-colors text-[#F4F1EA] text-[13px] font-semibold disabled:opacity-60"
              >
                {analyzing ? "Computing ATS Score…" : "Analyze ATS Score & Get Recommendations"}
              </button>

              {active.last_analysis && (() => {
                const a = active.last_analysis;
                const atsScore = a.ats_score ?? a.keyword_coverage_pct;
                const gradeColor =
                  atsScore >= 80 ? "#0B5D40" : atsScore >= 60 ? "#8A4F07" : "#962626";
                const gradeBg =
                  atsScore >= 80 ? "#E3F4ED" : atsScore >= 60 ? "#FDF2DF" : "#FBEAEA";
                return (
                  <div className="mt-4 p-4 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] space-y-4 text-[12.5px]">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] uppercase tracking-wider text-[#5C6E68]">ATS Score Report</div>
                        <p className="font-semibold text-[#122620] truncate">{a.target}</p>
                      </div>
                      <div
                        className="flex items-center gap-2 px-3 py-2 rounded-xl flex-shrink-0"
                        style={{ background: gradeBg, color: gradeColor }}
                      >
                        <span className="text-[22px] font-bold leading-none">{atsScore}</span>
                        <div className="text-[10px] leading-tight font-semibold">
                          <div>/100</div>
                          {a.grade && <div>Grade {a.grade}</div>}
                        </div>
                      </div>
                    </div>

                    {a.dimension_scores && a.dimension_scores.length > 0 && (
                      <div className="space-y-2">
                        {a.dimension_scores.map((d) => {
                          const pct = Math.min(100, (d.score / Math.max(1, d.max)) * 100);
                          return (
                            <div key={d.name}>
                              <div className="flex justify-between text-[11.5px] mb-0.5">
                                <span className="text-[#3E524C] font-medium">{d.name}</span>
                                <span className="font-semibold text-[#122620]">{d.score} / {d.max}</span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-[#E5DFD3] overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${pct}%`,
                                    background: pct >= 75 ? "#1C8A43" : pct >= 50 ? "#B4690E" : "#B43434",
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {a.contact_detected && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(["email", "phone", "linkedin", "github", "leetcode"] as const).map((k) => {
                          const ok = a.contact_detected?.[k];
                          return (
                            <span
                              key={k}
                              className="px-2 py-0.5 rounded-full text-[11px] font-medium capitalize"
                              style={{
                                background: ok ? "#E3F4ED" : "#ECE7DC",
                                color: ok ? "#0B5D40" : "#5C6E68",
                              }}
                            >
                              {ok ? "✓" : "○"} {k}
                            </span>
                          );
                        })}
                        {typeof a.word_count === "number" && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] bg-white border border-[#DDD6C8] text-[#3E524C]">
                            {a.word_count} words · {a.metrics_count ?? 0} metrics
                          </span>
                        )}
                      </div>
                    )}

                    {a.matched_keywords.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold uppercase text-[#0B5D40] mb-1">Matched Keywords</p>
                        <div className="flex flex-wrap gap-1">
                          {a.matched_keywords.map((kw) => (
                            <span key={kw} className="px-2 py-0.5 rounded bg-[#E3F4ED] text-[#0B5D40] text-[11px] font-medium">
                              {kw}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {a.missing_keywords.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold uppercase text-[#8A4F07] mb-1">Missing High-Impact Keywords</p>
                        <div className="flex flex-wrap gap-1">
                          {a.missing_keywords.map((kw) => (
                            <span key={kw} className="px-2 py-0.5 rounded bg-[#FDF2DF] text-[#8A4F07] text-[11px] font-medium">
                              + {kw}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {(a.recommendations && a.recommendations.length > 0) ? (
                      <div className="space-y-1.5 pt-1 border-t border-[#E5DFD3]">
                        <p className="text-[11.5px] font-semibold text-[#122620]">Actionable Recommendations</p>
                        {a.recommendations.map((rec, i) => (
                          <div
                            key={i}
                            className="p-2.5 rounded-lg bg-white border border-[#E5DFD3] flex items-start gap-2 text-[12px]"
                          >
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase flex-shrink-0 mt-0.5"
                              style={{
                                background:
                                  rec.priority === "high"
                                    ? "#FBEAEA"
                                    : rec.priority === "medium"
                                    ? "#FDF2DF"
                                    : "#E3F4ED",
                                color:
                                  rec.priority === "high"
                                    ? "#962626"
                                    : rec.priority === "medium"
                                    ? "#8A4F07"
                                    : "#0B5D40",
                              }}
                            >
                              {rec.priority}
                            </span>
                            <div className="text-[#3E524C]">
                              <strong className="text-[#122620]">{rec.category}:</strong> {rec.message}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      a.suggestions.length > 0 && (
                        <ul className="list-disc pl-5 space-y-1 text-[#3E524C]">
                          {a.suggestions.map((s, i) => <li key={i}>{s}</li>)}
                        </ul>
                      )
                    )}
                  </div>
                );
              })()}
            </div>
          </Card>
          </div>

          {active.faculty_reviews && active.faculty_reviews.length > 0 && (
            <Card title={`Faculty Placement Reviews (${active.faculty_reviews.length})`} subtitle="Verified human feedback from your assigned faculty mentor">
              <div className="space-y-2.5">
                {active.faculty_reviews.map((rv) => (
                  <div key={rv.id} className="p-3.5 rounded-lg bg-[#FAF8F4] border border-[#DDD6C8] text-[12.5px] space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#122620]">{rv.faculty_name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold uppercase ${
                        rv.status === "approved"
                          ? "bg-[#E3F4ED] text-[#0B5D40]"
                          : rv.status === "revision_requested"
                          ? "bg-[#FBEAEA] text-[#962626]"
                          : "bg-[#E3F2EE] text-[#0F6B5B]"
                      }`}>
                        {rv.status.replace("_", " ")}
                      </span>
                    </div>
                    <p className="text-[#3E524C]">{rv.comments}</p>
                    {rv.suggestions && <p className="text-[12px] text-[#0F6B5B]"><strong>Suggestion:</strong> {rv.suggestions}</p>}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

/* ── 6. PERSONALIZED LEARNING ROADMAP ──────────────────────────────────────── */
function RoadmapView() {
  const [data, setData] = useState<RoadmapResponse | null>(null);
  const [companies, setCompanies] = useState<PlacementCompanyOption[]>([]);
  const [goal, setGoal] = useState("Software Engineer");
  const [companyId, setCompanyId] = useState("");
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [pathFilter, setPathFilter] = useState<"all" | "gaps" | "adaptive" | "in_progress" | "completed">("all");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [adaptNotes, setAdaptNotes] = useState<{ signal: string; reason: string; added: string }[]>([]);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rm, cList] = await Promise.all([studentApi.getRoadmap(), studentApi.getCompanies()]);
      setData(rm);
      setCompanies(cList);
      if (rm.roadmap?.career_goal) setGoal(rm.roadmap.career_goal);
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Failed to load roadmap.") });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleGenerate = async () => {
    setGenerating(true);
    setBanner(null);
    setAdaptNotes([]);
    try {
      const res = await studentApi.generateRoadmap(goal, companyId || undefined);
      setData(res);
      setBanner({ type: "success", text: `Roadmap generated for ${goal}.` });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Could not generate roadmap.") });
    } finally {
      setGenerating(false);
    }
  };

  const handleAdapt = async () => {
    setAdapting(true);
    setBanner(null);
    try {
      const res = await studentApi.adaptRoadmap();
      setData(res);
      const list = res.adaptations || [];
      setAdaptNotes(list);
      setBanner({
        type: "success",
        text: list.length > 0
          ? `Adaptive learning added ${list.length} targeted milestone(s) from your live performance signals (existing progress preserved).`
          : `Roadmap verified against your live signals — no new weak spots detected (${res.gaps_refreshed || 0} gap flag(s) refreshed).`,
      });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Could not adapt roadmap.") });
    } finally {
      setAdapting(false);
    }
  };

  const toggleStatus = async (id: string, status: "pending" | "in_progress" | "completed") => {
    await studentApi.updateRoadmapItem(id, status);
    await load();
  };

  const cycleStatus = async (item: { id: string; status: "pending" | "in_progress" | "completed" }) => {
    const next = item.status === "pending" ? "in_progress" : item.status === "in_progress" ? "completed" : "pending";
    await toggleStatus(item.id, next);
  };

  const filteredItems = (data?.items || []).filter((it) => {
    if (pathFilter === "gaps") return it.is_skill_gap;
    if (pathFilter === "adaptive") return it.domain.toLowerCase().includes("adaptive");
    if (pathFilter === "in_progress") return it.status === "in_progress";
    if (pathFilter === "completed") return it.status === "completed";
    return true;
  });

  if (loading) return <div className="py-12 text-center text-[13px] text-[#5C6E68]">Loading learning roadmap…</div>;

  return (
    <div className="space-y-5">
      <StatusBanner banner={banner} onClose={() => setBanner(null)} />
      <Card title="Personalized Learning Roadmap" subtitle="Tailored to your career goal, listed skills, resume skills, and optional target company gaps">
        <div className="flex flex-col sm:flex-row gap-3">
          <select value={goal} onChange={(e) => setGoal(e.target.value)} className="flex-1 px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white">
            {(data?.available_goals || ["Software Engineer", "Full-Stack Developer", "AI / ML Engineer", "Cloud / DevOps Engineer"]).map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className="flex-1 px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white">
            <option value="">No specific company gap filter</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.target_role}</option>)}
          </select>
          <button onClick={handleGenerate} disabled={generating} className="px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-medium hover:bg-[#0B5346] disabled:opacity-60 whitespace-nowrap">
            {generating ? "Generating…" : data?.roadmap ? "Regenerate" : "Generate roadmap"}
          </button>
          {data?.roadmap && (
            <button
              onClick={handleAdapt}
              disabled={adapting}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#122620] text-[#F4F1EA] text-[13px] font-medium hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
              title="Dynamically inject remediation milestones from MCQ, LeetCode, and mock interview signals"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${adapting ? "animate-spin" : ""}`} />
              {adapting ? "Adapting…" : "Adapt from My Signals"}
            </button>
          )}
        </div>

        {data?.roadmap && (
          <div className="mt-5">
            <div className="flex items-center justify-between text-[13px] mb-1.5">
              <span className="font-semibold text-[#122620]">{data.roadmap.career_goal}</span>
              <span className="font-semibold text-[#0F6B5B]">{data.progress_pct}% ({data.completed_count}/{data.total_count})</span>
            </div>
            <div className="h-2.5 rounded-full bg-[#E5DFD3] overflow-hidden">
              <div className="h-full rounded-full bg-[#0F6B5B] transition-all" style={{ width: `${data.progress_pct}%` }} />
            </div>
          </div>
        )}

        {/* Dynamic Adaptive Learning Log */}
        {adaptNotes.length > 0 && (
          <div className="mt-4 p-3.5 rounded-xl bg-[#FDF2DF] border border-[#EBD0A2] space-y-1.5 text-[12.5px]">
            <p className="font-semibold text-[#8A4F07]">Dynamic Adaptive Learning Adjustments</p>
            {adaptNotes.map((ad, i) => (
              <p key={i} className="text-[#5C3A0B]">
                • <strong>{ad.signal}:</strong> {ad.reason} → Added <em>{ad.added}</em>
              </p>
            ))}
          </div>
        )}
      </Card>

      {/* AI Skill Gap Detector Card */}
      {data?.skill_gap_summary && (
        <Card
          title="AI Skill Gap Detector"
          subtitle={`Compares your profile & resume skills against ${data.roadmap?.career_goal || "your target role"} requirements`}
          action={
            <span className="px-2.5 py-1 rounded-full text-[11.5px] font-bold bg-[#E3F2EE] text-[#0F6B5B] border border-[#B7DEC9]">
              {data.skill_gap_summary.coverage_pct}% Covered
            </span>
          }
        >
          <div className="h-2 rounded-full bg-[#EFEAE0] overflow-hidden mb-4">
            <div className="h-full rounded-full bg-[#1C8A43] transition-all" style={{ width: `${data.skill_gap_summary.coverage_pct}%` }} />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12px]">
            <div>
              <p className="font-semibold text-[#0B5D40] mb-1.5">Covered Skills ({data.skill_gap_summary.covered.length})</p>
              {data.skill_gap_summary.covered.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {data.skill_gap_summary.covered.map((sk) => (
                    <span key={sk} className="px-2.5 py-1 rounded-md bg-[#E3F4ED] border border-[#B7DEC9] text-[#0B5D40] font-medium">✓ {sk}</span>
                  ))}
                </div>
              ) : (
                <p className="text-[#6B7B75]">No matching skills detected yet.</p>
              )}
            </div>
            <div>
              <p className="font-semibold text-[#962626] mb-1.5">Detected Skill Gaps ({data.skill_gap_summary.missing.length})</p>
              {data.skill_gap_summary.missing.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {data.skill_gap_summary.missing.map((sk) => (
                    <span key={sk} className="px-2.5 py-1 rounded-md bg-[#FBEAEA] border border-[#E8C5C5] text-[#962626] font-medium">! {sk}</span>
                  ))}
                </div>
              ) : (
                <p className="text-[#0B5D40]">All core role skills covered!</p>
              )}
            </div>
          </div>
        </Card>
      )}

      {data?.guidance_notes && data.guidance_notes.length > 0 && (
        <Card title={`Faculty Guidance Notes (${data.guidance_notes.length})`} subtitle="Approved learning recommendations and resources shared directly by your faculty mentor">
          <div className="space-y-2.5">
            {data.guidance_notes.map((g) => (
              <div key={g.id} className="p-3.5 rounded-lg bg-[#E3F2EE]/60 border border-[#C5E0D9] text-[12.5px] space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#0B5D40]">{g.faculty_name}</span>
                  <span className="text-[11px] text-[#5C6E68]">
                    {g.created_at ? new Date(g.created_at).toLocaleDateString() : ""}
                  </span>
                </div>
                <p className="text-[#122620]">{g.recommendation}</p>
                {(g.resource_title || g.resource_url) && (
                  g.resource_url ? (
                    <a href={g.resource_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0F6B5B] hover:underline">
                      <ExternalLink className="w-3 h-3" /> {g.resource_title || g.resource_url}
                    </a>
                  ) : (
                    <p className="text-[11.5px] text-[#3E524C]">Resource: {g.resource_title}</p>
                  )
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Interactive Learning Path (Connected Timeline) */}
      {data && data.items.length > 0 ? (
        <Card
          title="Interactive Learning Path"
          subtitle="Click any milestone node to cycle status (Pending → In Progress → Completed) or filter your path"
          action={
            <div className="flex flex-wrap gap-1 bg-[#FAF8F4] p-0.5 rounded-lg border border-[#DDD6C8] text-[11px]">
              {(
                [
                  { id: "all", label: `All (${data.items.length})` },
                  { id: "gaps", label: `Skill Gaps (${data.items.filter((i) => i.is_skill_gap).length})` },
                  { id: "adaptive", label: `Adaptive (${data.items.filter((i) => i.domain.toLowerCase().includes("adaptive")).length})` },
                  { id: "in_progress", label: `In Progress (${data.items.filter((i) => i.status === "in_progress").length})` },
                  { id: "completed", label: `Done (${data.items.filter((i) => i.status === "completed").length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setPathFilter(f.id)}
                  className={`px-2 py-1 rounded-md font-medium transition-colors ${
                    pathFilter === f.id ? "bg-white text-[#0F6B5B] shadow-sm" : "text-[#5C6E68]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          }
        >
          {filteredItems.length === 0 ? (
            <div className="py-8 text-center space-y-3 border border-dashed border-[#DDD6C8] rounded-xl bg-[#FAF8F4]">
              <p className="text-[13.5px] font-semibold text-[#122620]">
                {pathFilter === "adaptive" ? "No adaptive milestones generated yet for this roadmap" : "No milestones in this filter"}
              </p>
              <p className="text-[12px] text-[#5C6E68]">
                {pathFilter === "adaptive"
                  ? "Run Dynamic Adaptive Learning to analyze your quizzes, LeetCode stats, mock interviews, resume, and skill gaps."
                  : "Try switching to All to view your full connected path."}
              </p>
              {pathFilter === "adaptive" && (
                <button
                  onClick={handleAdapt}
                  disabled={adapting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[12.5px] font-medium hover:bg-[#0B5346] disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${adapting ? "animate-spin" : ""}`} />
                  {adapting ? "Adapting…" : "Run Dynamic Adaptive Learning"}
                </button>
              )}
            </div>
          ) : (
            <div className="relative pl-9 space-y-3">
              {/* Connected Vertical Rail */}
              <div className="absolute left-[15px] top-4 bottom-4 w-0.5 bg-[#DDD6C8]" />
              {filteredItems.map((item) => {
                const isAdaptive = item.domain.toLowerCase().includes("adaptive");
                const isSelected = selectedItemId === item.id;
                const nodeStyle =
                  item.status === "completed"
                    ? "bg-[#1C8A43] border-[#1C8A43] text-white"
                    : item.status === "in_progress"
                    ? "bg-[#FDF2DF] border-[#B4690E] text-[#8A4F07]"
                    : "bg-white border-[#C9C2B3] text-[#6B7B75]";
                return (
                  <div key={item.id} className="relative">
                    {/* Clickable Milestone Node */}
                    <button
                      type="button"
                      onClick={() => cycleStatus(item)}
                      title="Click to cycle status"
                      className={`-left-9 top-3.5 absolute w-7 h-7 rounded-full border-2 flex items-center justify-center text-[11px] font-bold transition-transform hover:scale-110 ${nodeStyle}`}
                    >
                      {item.status === "completed" ? "✓" : item.status === "in_progress" ? "◐" : item.target_week}
                    </button>

                    <div
                      onClick={() => setSelectedItemId(isSelected ? null : item.id)}
                      className={`p-4 rounded-xl border transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isSelected
                          ? "bg-[#E3F2EE]/40 border-[#0F6B5B]"
                          : isAdaptive
                          ? "bg-[#FDF2DF]/45 border-[#EBD0A2] hover:border-[#B4690E]"
                          : "bg-[#FAF8F4] border-[#DDD6C8] hover:border-[#0F6B5B]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded text-[10.5px] font-semibold bg-white border border-[#DDD6C8] text-[#3E524C]">
                            Week {item.target_week}
                          </span>
                          <span className="text-[11.5px] font-medium text-[#0F6B5B]">{item.domain}</span>
                          {item.is_skill_gap && (
                            <span className="px-2 py-0.5 rounded text-[10.5px] font-semibold bg-[#FBEAEA] text-[#962626] border border-[#E8C5C5]">Skill Gap</span>
                          )}
                          {isAdaptive && (
                            <span className="px-2 py-0.5 rounded text-[10.5px] font-semibold bg-[#FDF2DF] text-[#8A4F07] border border-[#EBD0A2]">Adaptive</span>
                          )}
                        </div>
                        <p className={`text-[13.5px] font-semibold mt-1 ${item.status === "completed" ? "line-through text-[#6B7B75]" : "text-[#122620]"}`}>
                          {item.topic}
                        </p>
                        {isSelected && (
                          <p className="text-[11.5px] text-[#5C6E68] mt-1.5">
                            {item.is_skill_gap
                              ? "This milestone addresses a detected gap between your current skills/signals and your target path."
                              : "Core milestone reinforcing your existing strengths."}
                            {" "}Click the node circle on the left or use the selector to update progress.
                          </p>
                        )}
                      </div>
                      <select
                        value={item.status}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => toggleStatus(item.id, e.target.value as "pending" | "in_progress" | "completed")}
                        className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12.5px] bg-white self-start sm:self-center flex-shrink-0"
                      >
                        <option value="pending">Pending</option>
                        <option value="in_progress">In Progress</option>
                        <option value="completed">Completed</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <EmptyState
            title="No learning roadmap generated yet"
            description="Choose a career goal above to generate weekly milestones tailored to your current skills."
          />
        </Card>
      )}
    </div>
  );
}

/* ── 7. AI MOCK INTERVIEWS ─────────────────────────────────────────────────── */
function MockInterviewsView() {
  const [mode, setMode] = useState<"guided" | "voice" | "mcq">("guided");
  const [category, setCategory] = useState("all");
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [selected, setSelected] = useState<InterviewQuestion | null>(null);
  const [answer, setAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [latest, setLatest] = useState<InterviewAttempt | null>(null);
  const [history, setHistory] = useState<InterviewAttempt[]>([]);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Built-in AI Voice Assistant state (Web Speech API — 100% local, zero paid APIs)
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const recognitionRef = useRef<any>(null);
  const timerRef = useRef<number | null>(null);

  // Adaptive Non-Repeating Skill MCQ state
  const [mcqStats, setMcqStats] = useState<McqStats | null>(null);
  const [mcqFocus, setMcqFocus] = useState("auto");
  const [mcqCount, setMcqCount] = useState(5);
  const [mcqSet, setMcqSet] = useState<McqGenerateResponse | null>(null);
  const [mcqChoices, setMcqChoices] = useState<Record<string, number>>({});
  const [mcqResult, setMcqResult] = useState<McqSubmitResponse | null>(null);
  const [mcqLoading, setMcqLoading] = useState(false);
  const [mcqSubmitting, setMcqSubmitting] = useState(false);

  const stopSpeaking = useCallback(() => {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    setIsSpeaking(false);
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = speechRate;
        utter.pitch = 1.0;
        const voices = window.speechSynthesis.getVoices();
        const preferred =
          voices.find((v) => /en[-_]IN|en[-_]GB|en[-_]US/i.test(v.lang) && /natural|google|samantha|aria|microsoft/i.test(v.name)) ||
          voices.find((v) => v.lang.startsWith("en"));
        if (preferred) utter.voice = preferred;
        utter.onstart = () => setIsSpeaking(true);
        utter.onend = () => setIsSpeaking(false);
        utter.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utter);
      } catch {
        setIsSpeaking(false);
      }
    },
    [voiceEnabled, speechRate]
  );

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setIsListening(false);
    setTimerRunning(false);
  }, []);

  const startListening = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setBanner({
        type: "error",
        text: "Live voice input requires Chrome or Edge. You can still type your answer below.",
      });
      return;
    }
    stopSpeaking();
    try {
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      let baseText = answer.trim();
      rec.onresult = (event: any) => {
        let finalChunk = "";
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalChunk += transcript + " ";
          } else {
            interim += transcript;
          }
        }
        if (finalChunk) {
          baseText = `${baseText} ${finalChunk}`.trim();
        }
        setAnswer(`${baseText}${interim ? " " + interim : ""}`.trim());
      };
      rec.onerror = () => {
        setIsListening(false);
        setTimerRunning(false);
      };
      rec.onend = () => {
        setIsListening(false);
        setTimerRunning(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
      setTimerRunning(true);
    } catch {
      setBanner({ type: "error", text: "Unable to access microphone. Check browser permissions." });
    }
  }, [answer, stopSpeaking]);

  useEffect(() => {
    if (!timerRunning) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }
    timerRef.current = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [timerRunning]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      stopListening();
    };
  }, [stopSpeaking, stopListening]);

  const loadQuestions = useCallback(async (cat: string) => {
    try {
      const qs = await studentApi.getInterviewQuestions(cat);
      setQuestions(qs);
      if (qs.length > 0) setSelected(qs[0]);
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Unable to load questions.") });
    }
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const res = await studentApi.getInterviewAttempts(15, 0);
      setHistory(res.items);
    } catch {
      // non-fatal
    }
  }, []);

  const loadMcqStats = useCallback(async () => {
    try {
      setMcqStats(await studentApi.getMcqStats());
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    loadQuestions(category);
  }, [category, loadQuestions]);

  useEffect(() => {
    loadHistory();
    loadMcqStats();
  }, [loadHistory, loadMcqStats]);

  const handleAskQuestion = (q: InterviewQuestion) => {
    stopListening();
    setSelected(q);
    setLatest(null);
    setAnswer("");
    setElapsedSec(0);
    if (voiceEnabled) {
      speakText(`Question: ${q.question}`);
    }
  };

  const handleNextQuestion = () => {
    if (questions.length === 0) return;
    const idx = selected ? questions.findIndex((x) => x.id === selected.id) : -1;
    const next = questions[(idx + 1) % questions.length];
    handleAskQuestion(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || answer.trim().length < 5) return;
    stopListening();
    stopSpeaking();
    setSubmitting(true);
    setBanner(null);
    try {
      const attempt = await studentApi.submitInterviewAttempt(selected.id, answer.trim());
      setLatest(attempt);
      setAnswer("");
      await loadHistory();
      setBanner({ type: "success", text: "Answer evaluated by AI rubric." });
      if (voiceEnabled) {
        const improveMsg =
          attempt.feedback.improvements.length > 0
            ? ` To improve: ${attempt.feedback.improvements[0]}`
            : "";
        speakText(
          `You scored ${Math.round(attempt.rubric_score)} out of 100.${improveMsg} Click Next Question when ready.`
        );
      }
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Submission failed.") });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateMcqs = async () => {
    setMcqLoading(true);
    setMcqResult(null);
    setMcqChoices({});
    setBanner(null);
    try {
      const data = await studentApi.generateMcqs(mcqCount, mcqFocus);
      setMcqSet(data);
      await loadMcqStats();
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Failed to generate fresh MCQs.") });
    } finally {
      setMcqLoading(false);
    }
  };

  const handleSubmitMcqs = async () => {
    if (!mcqSet) return;
    const answers = mcqSet.questions
      .filter((q) => mcqChoices[q.attempt_id] !== undefined)
      .map((q) => ({ attempt_id: q.attempt_id, selected_index: mcqChoices[q.attempt_id] }));
    if (answers.length === 0) {
      setBanner({ type: "error", text: "Select at least one answer before submitting." });
      return;
    }
    setMcqSubmitting(true);
    try {
      const res = await studentApi.submitMcqs(answers);
      setMcqResult(res);
      await loadMcqStats();
      setBanner({
        type: "success",
        text: `Quiz graded: ${res.correct}/${res.total} correct (${res.accuracy_pct}%). These questions will never repeat for your account.`,
      });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Could not submit quiz.") });
    } finally {
      setMcqSubmitting(false);
    }
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

  const categories = ["all", "dsa", "dbms", "os", "cn", "oops", "technical", "hr"];

  return (
    <div className="space-y-5">
      <StatusBanner banner={banner} onClose={() => setBanner(null)} />

      {/* Mode Switcher: Guided Voice Agent vs Practice vs Unique MCQs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap p-1 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4]">
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              stopListening();
              setMode("guided");
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition-colors"
            style={{
              background: mode === "guided" ? "#122620" : "transparent",
              color: mode === "guided" ? "#F4F1EA" : "#3E524C",
            }}
          >
            <Volume2 className="w-4 h-4" />
            Voice Agent (Full Eval)
          </button>
          <button
            type="button"
            onClick={() => setMode("voice")}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition-colors"
            style={{
              background: mode === "voice" ? "#122620" : "transparent",
              color: mode === "voice" ? "#F4F1EA" : "#3E524C",
            }}
          >
            <Mic className="w-4 h-4" />
            Practice Mode
          </button>
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              stopListening();
              setMode("mcq");
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition-colors"
            style={{
              background: mode === "mcq" ? "#122620" : "transparent",
              color: mode === "mcq" ? "#F4F1EA" : "#3E524C",
            }}
          >
            <ListChecks className="w-4 h-4" />
            Skill MCQs (Unique)
          </button>
        </div>

        {mode === "voice" && (
          <div className="flex items-center gap-2 text-[12px]">
            <button
              type="button"
              onClick={() => {
                if (voiceEnabled) stopSpeaking();
                setVoiceEnabled((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white font-medium text-[#122620]"
            >
              {voiceEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#0F6B5B]" /> : <VolumeX className="w-3.5 h-3.5 text-[#5C6E68]" />}
              {voiceEnabled ? "AI Voice On" : "Muted"}
            </button>
            <select
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white text-[#122620] font-medium"
              aria-label="Voice speed"
            >
              <option value={0.9}>0.9x</option>
              <option value={1.0}>1.0x</option>
              <option value={1.15}>1.15x</option>
            </select>
          </div>
        )}
      </div>

      {mode === "guided" ? (
        <VoiceInterviewAgent
          onCompleted={() => {
            loadHistory();
            loadMcqStats();
          }}
        />
      ) : mode === "voice" ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className="px-3 py-1.5 rounded-lg text-[12px] font-semibold uppercase border transition-colors"
                style={{
                  background: category === cat ? "#122620" : "#FFFFFF",
                  color: category === cat ? "#F4F1EA" : "#3E524C",
                  borderColor: category === cat ? "#122620" : "#DDD6C8",
                }}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <Card title="Placement Questions" className="lg:col-span-1">
              <div className="space-y-2 max-h-[450px] overflow-y-auto pr-1">
                {questions.map((q) => (
                  <button
                    key={q.id}
                    onClick={() => handleAskQuestion(q)}
                    className="w-full text-left p-3 rounded-lg border text-[12.5px] transition-colors"
                    style={{
                      borderColor: selected?.id === q.id ? "#0F6B5B" : "#E5DFD3",
                      background: selected?.id === q.id ? "#F3FAF8" : "#FAF8F4",
                    }}
                  >
                    <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase mb-1">
                      <span className="text-[#0F6B5B]">{q.category}</span>
                      <span className="text-[#6B7B75]">{q.difficulty}</span>
                    </div>
                    <p className="text-[#122620] line-clamp-3">{q.question}</p>
                  </button>
                ))}
              </div>
            </Card>

            <Card
              title="AI Voice Interviewer"
              subtitle="HackerRank-style placement practice · Local voice synthesis & live speech recognition"
              className="lg:col-span-2"
              action={
                <span className="px-2.5 py-1 rounded-md text-[11.5px] mono font-semibold bg-[#FAF8F4] border border-[#DDD6C8] text-[#122620]">
                  {formatTimer(elapsedSec)}
                </span>
              }
            >
              {selected ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[14.5px] font-semibold text-[#122620] leading-relaxed">{selected.question}</p>
                      <button
                        type="button"
                        onClick={() => (isSpeaking ? stopSpeaking() : speakText(selected.question))}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#122620] text-[#F4F1EA] text-[12px] font-medium flex-shrink-0 hover:bg-[#0F6B5B]"
                      >
                        {isSpeaking ? <Square className="w-3 h-3" /> : <Volume2 className="w-3.5 h-3.5" />}
                        {isSpeaking ? "Stop" : "Ask Aloud"}
                      </button>
                    </div>
                    {isSpeaking && (
                      <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#0F6B5B]">
                        <span className="w-1.5 h-3 rounded-full bg-[#0F6B5B] animate-pulse" />
                        <span className="w-1.5 h-4 rounded-full bg-[#1C8A43] animate-pulse" />
                        <span className="w-1.5 h-2.5 rounded-full bg-[#0F6B5B] animate-pulse" />
                        <span>AI Interviewer is speaking…</span>
                      </div>
                    )}
                    <ul className="list-disc pl-5 text-[12px] text-[#5C6E68] space-y-0.5">
                      {selected.criteria.map((c, i) => <li key={i}>{c}</li>)}
                    </ul>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={isListening ? stopListening : startListening}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition-colors"
                        style={{
                          background: isListening ? "#962626" : "#0F6B5B",
                          color: "#FFFFFF",
                        }}
                      >
                        {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        {isListening ? "Stop Speaking" : "Speak Your Answer"}
                      </button>
                      {isListening && (
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#962626]">
                          <span className="w-2 h-2 rounded-full bg-[#B43434] animate-pulse" />
                          Listening live…
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={handleNextQuestion}
                        className="ml-auto inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#DDD6C8] text-[12px] font-medium text-[#3E524C] hover:bg-[#FAF8F4]"
                      >
                        Next Question <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <textarea
                      required
                      rows={5}
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      placeholder="Speak using the microphone above, or type your structured answer here…"
                      className="w-full px-3 py-2.5 rounded-lg border border-[#DDD6C8] text-[13px] focus:outline-none focus:border-[#0F6B5B]"
                    />
                    <button
                      type="submit"
                      disabled={submitting || answer.trim().length < 5}
                      className="px-4 py-2 rounded-lg bg-[#122620] text-[#F4F1EA] text-[13px] font-semibold hover:bg-[#0F6B5B] disabled:opacity-60"
                    >
                      {submitting ? "Evaluating…" : "Submit & Get Voice Feedback"}
                    </button>
                  </form>

                  {latest && (
                    <div className="p-4 rounded-xl border border-[#B7DEC9] bg-[#F3FAF8] space-y-2.5 text-[12.5px]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#122620]">Rubric Score</span>
                        <span className="text-[18px] font-bold text-[#0F6B5B]">{latest.rubric_score} / {latest.max_score}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11.5px]">
                        <div className="bg-white border border-[#DDD6C8] rounded p-2">Concepts: <strong>{latest.feedback.breakdown.concept_coverage}/60</strong></div>
                        <div className="bg-white border border-[#DDD6C8] rounded p-2">Depth: <strong>{latest.feedback.breakdown.depth_and_clarity}/25</strong></div>
                        <div className="bg-white border border-[#DDD6C8] rounded p-2">Structure: <strong>{latest.feedback.breakdown.structure_and_examples}/15</strong></div>
                      </div>
                      {latest.feedback.strengths.length > 0 && (
                        <p className="text-[#0B5D40]"><strong>Strengths:</strong> {latest.feedback.strengths.join(" ")}</p>
                      )}
                      {latest.feedback.improvements.length > 0 && (
                        <p className="text-[#8A4F07]"><strong>To improve:</strong> {latest.feedback.improvements.join(" ")}</p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <EmptyState title="Select a question" description="Choose a question from the list to begin your voice interview." />
              )}
            </Card>
          </div>

          <Card title="Previous Interview History" subtitle="Persisted strictly to your student account">
            {history.length > 0 ? (
              <div className="space-y-2">
                {history.map((h) => (
                  <div key={h.id} className="p-3 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] flex items-center justify-between gap-3 text-[12.5px]">
                    <div className="min-w-0">
                      <span className="text-[10.5px] font-semibold uppercase text-[#0F6B5B] mr-2">{h.category}</span>
                      <span className="font-medium text-[#122620]">{h.question_text}</span>
                    </div>
                    <span className="font-semibold text-[#122620] flex-shrink-0">{h.rubric_score}/100</span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No attempts yet" description="Complete your first voice mock interview above to build your history." />
            )}
          </Card>
        </>
      ) : (
        <div className="space-y-5">
          {/* Mastery Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#DDD6C8] rounded-xl border border-[#DDD6C8] bg-white overflow-hidden">
            <div className="p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#5C6E68]">Unique Seen</div>
              <div className="mt-1 text-[20px] font-semibold text-[#122620]">{mcqStats?.total_seen ?? 0}</div>
            </div>
            <div className="p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#5C6E68]">Answered</div>
              <div className="mt-1 text-[20px] font-semibold text-[#122620]">{mcqStats?.total_answered ?? 0}</div>
            </div>
            <div className="p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#5C6E68]">Accuracy</div>
              <div className="mt-1 text-[20px] font-semibold text-[#0F6B5B]">{mcqStats?.accuracy_pct ?? 0}%</div>
            </div>
            <div className="p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#5C6E68]">Repeat Policy</div>
              <div className="mt-1 text-[14px] font-semibold text-[#1C8A43]">0 Repeats Guaranteed</div>
            </div>
          </div>

          <Card
            title="Adaptive Skill-Based MCQ Generator"
            subtitle="Every student gets distinct questions tailored to their saved skills & resume — previously attended questions never repeat."
          >
            <div className="flex flex-wrap items-end gap-3 mb-4">
              <label className="block">
                <span className="text-[11.5px] font-medium text-[#3E524C]">Skill Focus</span>
                <select
                  value={mcqFocus}
                  onChange={(e) => setMcqFocus(e.target.value)}
                  className="mt-1 block px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
                >
                  <option value="auto">Auto (My Skills &amp; Goal)</option>
                  <option value="python">Python</option>
                  <option value="dsa">DSA &amp; Complexity</option>
                  <option value="sql">SQL &amp; DBMS</option>
                  <option value="os">Operating Systems</option>
                  <option value="cn">Computer Networks</option>
                  <option value="javascript">JavaScript &amp; React</option>
                  <option value="ml">Machine Learning &amp; AI</option>
                  <option value="docker">Docker &amp; DevOps</option>
                  <option value="security">Security</option>
                </select>
              </label>

              <label className="block">
                <span className="text-[11.5px] font-medium text-[#3E524C]">Questions</span>
                <select
                  value={mcqCount}
                  onChange={(e) => setMcqCount(Number(e.target.value))}
                  className="mt-1 block px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
                >
                  <option value={5}>5 Questions</option>
                  <option value={8}>8 Questions</option>
                  <option value={10}>10 Questions</option>
                </select>
              </label>

              <button
                type="button"
                onClick={handleGenerateMcqs}
                disabled={mcqLoading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-semibold hover:bg-[#0B5346] disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${mcqLoading ? "animate-spin" : ""}`} />
                {mcqLoading ? "Generating Unique Set…" : mcqSet ? "Generate Fresh Unique Set" : "Start Adaptive Quiz"}
              </button>
            </div>

            {!mcqSet ? (
              <EmptyState
                title="Ready for your personalized skill quiz"
                description="Click Start Adaptive Quiz to generate fresh non-repeating MCQs unique to your account."
              />
            ) : !mcqResult ? (
              <div className="space-y-4">
                <p className="text-[12px] text-[#5C6E68]">
                  Generated <strong>{mcqSet.count}</strong> fresh question(s) · Excluded{" "}
                  <strong>{mcqSet.previously_seen_excluded}</strong> previously attended question(s)
                </p>
                {mcqSet.questions.map((q, qi) => (
                  <div key={q.attempt_id} className="p-4 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase">
                      <span className="text-[#0F6B5B]">Q{qi + 1} · {q.skill}</span>
                      <span className="text-[#6B7B75]">{q.difficulty}</span>
                    </div>
                    <p className="text-[13.5px] font-semibold text-[#122620]">{q.question}</p>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {q.options.map((opt, oi) => {
                        const checked = mcqChoices[q.attempt_id] === oi;
                        return (
                          <button
                            key={oi}
                            type="button"
                            onClick={() =>
                              setMcqChoices((prev) => ({ ...prev, [q.attempt_id]: oi }))
                            }
                            className="text-left px-3 py-2.5 rounded-lg border text-[12.5px] transition-colors"
                            style={{
                              borderColor: checked ? "#0F6B5B" : "#DDD6C8",
                              background: checked ? "#E3F2EE" : "#FFFFFF",
                              color: "#122620",
                              fontWeight: checked ? 600 : 400,
                            }}
                          >
                            <span className="mr-2 font-semibold text-[#5C6E68]">
                              {String.fromCharCode(65 + oi)}.
                            </span>
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={handleSubmitMcqs}
                  disabled={mcqSubmitting}
                  className="w-full py-2.5 rounded-lg bg-[#122620] text-[#F4F1EA] text-[13.5px] font-semibold hover:bg-[#0F6B5B] disabled:opacity-60"
                >
                  {mcqSubmitting ? "Grading…" : "Submit Quiz & View Explanations"}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#E3F4ED] border border-[#B7DEC9] flex items-center justify-between">
                  <div>
                    <div className="text-[14px] font-semibold text-[#0B5D40]">
                      Score: {mcqResult.correct} / {mcqResult.total} ({mcqResult.accuracy_pct}%)
                    </div>
                    <p className="text-[12px] text-[#3E524C]">
                      All {mcqResult.total} question(s) are permanently logged so you won&apos;t see them again.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateMcqs}
                    className="px-3.5 py-2 rounded-lg bg-[#122620] text-[#F4F1EA] text-[12.5px] font-semibold hover:bg-[#0F6B5B]"
                  >
                    Next Fresh Set
                  </button>
                </div>

                {mcqResult.results.map((r, ri) => (
                  <div
                    key={r.attempt_id}
                    className="p-4 rounded-xl border space-y-2 text-[12.5px]"
                    style={{
                      borderColor: r.is_correct ? "#B7DEC9" : "#EBC2C2",
                      background: r.is_correct ? "#F3FAF8" : "#FBEAEA",
                    }}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className="text-[#122620]">Q{ri + 1} · {r.skill}</span>
                      <span className={r.is_correct ? "text-[#0B5D40]" : "text-[#962626]"}>
                        {r.is_correct ? "✓ Correct" : "✗ Incorrect"}
                      </span>
                    </div>
                    <p className="font-medium text-[#122620]">{r.question}</p>
                    <p className="text-[#3E524C]">
                      <strong>Your answer:</strong> {r.options[r.selected_index]} ·{" "}
                      <strong className="text-[#0B5D40]">Correct:</strong> {r.options[r.correct_index]}
                    </p>
                    <p className="text-[#5C6E68] text-[12px]">{r.explanation}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {mcqStats && mcqStats.skill_breakdown.length > 0 && (
            <Card title="Skill Mastery Breakdown" subtitle="Your cumulative accuracy across unique attempted questions">
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {mcqStats.skill_breakdown.map((sb) => (
                  <div key={sb.skill} className="p-3 rounded-lg border border-[#DDD6C8] bg-[#FAF8F4]">
                    <div className="flex justify-between text-[12.5px] font-semibold text-[#122620]">
                      <span>{sb.skill}</span>
                      <span className="text-[#0F6B5B]">{sb.accuracy_pct}%</span>
                    </div>
                    <div className="text-[11px] text-[#5C6E68] mt-0.5">
                      {sb.correct} / {sb.attempted} correct
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
