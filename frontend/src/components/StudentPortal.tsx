import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Briefcase,
  CheckCircle2,
  Compass,
  FileText,
  GraduationCap,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Upload,
  User,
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
import { useAuth } from "../context/AuthContext";
import {
  studentApi,
  type AcademicsResponse,
  type InterviewAttempt,
  type InterviewQuestion,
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
  | "interviews";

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
              <p className="text-[11px] text-[#5C6E68] hidden sm:block">AURA Student Intelligence Portal</p>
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
          {activeTab === "assistant" && (
            <div className="space-y-4">
              <div className="bg-white border border-[#DDD6C8] rounded-xl px-5 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#122620]">AI Campus Assistant</h2>
                  <p className="text-[12px] text-[#5C6E68]">Grounded PS7 Q&A with citations and in-line AURA safety firewall.</p>
                </div>
                <span className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#E3F2EE] text-[#0F6B5B]">Local Engine</span>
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
                  <p className="text-[12px] text-[#5C6E68]">Existing eligibility calculator: Normalized GPA (40%) + Skills Match (60%).</p>
                </div>
                <span className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#E3F2EE] text-[#0F6B5B]">PS7 Module</span>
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

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <section className="bg-white border border-[#DDD6C8] rounded-xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#0F6B5B]">Welcome back</p>
          <h2 className="text-[22px] font-semibold text-[#122620] mt-0.5">{student.full_name}</h2>
          <p className="text-[13px] text-[#5C6E68] mt-1">
            {metaParts.length > 0 ? metaParts.join(" · ") : "Complete your profile to display department, year, and academic period."}
          </p>
        </div>
        <button
          onClick={() => onNavigate("profile")}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DDD6C8] bg-[#FAF8F4] hover:bg-[#ECE7DC] text-[13px] font-medium text-[#122620] self-start sm:self-center"
        >
          <User className="w-3.5 h-3.5" /> Update profile
        </button>
      </section>

      {/* Complete Student Profile Details */}
      <Card
        title="Student Details"
        subtitle={student.bio ? student.bio : "Complete profile, academic, and contact information on record"}
        action={
          <button onClick={() => onNavigate("profile")} className="text-[12px] font-medium text-[#0F6B5B] hover:underline">
            Edit details
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {studentDetails.map((item) => (
            <div key={item.label} className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]">
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#6B7B75]">{item.label}</p>
              <p className={`text-[13px] mt-1 break-words ${item.value.startsWith("Not ") ? "text-[#6B7B75]" : "font-medium text-[#122620]"}`}>
                {item.value}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-4 pt-4 border-t border-[#EFEAE0] grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#6B7B75] mb-2">
              Skills ({skills.length})
            </p>
            {skills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {skills.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#E3F2EE] text-[#0F6B5B] text-[12px] font-medium">
                    {s.skill_name}
                    <span className="text-[10.5px] opacity-80 capitalize">({s.proficiency})</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-[#6B7B75]">No skills added yet.</p>
            )}
          </div>
          <div>
            <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#6B7B75] mb-2">
              Latest Resume
            </p>
            {latest_resume ? (
              <div className="text-[12.5px] text-[#122620]">
                <p className="font-medium truncate">{latest_resume.original_filename}</p>
                <p className="text-[11.5px] text-[#5C6E68] mt-0.5">
                  {latest_resume.extracted_skills_count} skills detected · {latest_resume.missing_sections.length} missing section(s)
                </p>
              </div>
            ) : (
              <p className="text-[12.5px] text-[#6B7B75]">No resume uploaded yet.</p>
            )}
          </div>
        </div>
      </Card>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            onClick={() => onNavigate(kpi.tab)}
            className="text-left bg-white border border-[#DDD6C8] hover:border-[#0F6B5B] rounded-xl p-4 shadow-sm transition-colors"
          >
            <p className="text-[12px] font-medium text-[#5C6E68]">{kpi.label}</p>
            <p className={`mt-2 font-semibold text-[#122620] ${kpi.value === "Not yet available" ? "text-[15px] text-[#6B7B75]" : "text-[22px]"}`}>
              {kpi.value}
            </p>
            <p className="text-[11.5px] text-[#6B7B75] mt-1">{kpi.hint}</p>
          </button>
        ))}
      </div>

      {/* Academic Progress + Career Readiness */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card
          title="Academic Progress"
          subtitle="Semester-wise GPA trend from recorded data"
          className="lg:col-span-2"
          action={
            <button onClick={() => onNavigate("academics")} className="text-[12px] font-medium text-[#0F6B5B] hover:underline">
              View details
            </button>
          }
        >
          {academics.semester_trend.length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={academics.semester_trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                  <XAxis dataKey="semester" tickFormatter={(v) => `Sem ${v}`} tick={{ fontSize: 12, fill: "#5C6E68" }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 12, fill: "#5C6E68" }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="gpa" stroke="#0F6B5B" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              title="No semester records yet"
              description="Add your subject marks and grade points in Academic Intelligence to track your semester GPA trend."
              action={
                <button onClick={() => onNavigate("academics")} className="px-3.5 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12.5px] font-medium">
                  Go to Academic Intelligence
                </button>
              }
            />
          )}
        </Card>

        <Card title="Career Readiness" subtitle="Current preparation status">
          <div className="space-y-3 text-[13px]">
            <div className="flex items-center justify-between py-2 border-b border-[#EFEAE0]">
              <span className="text-[#5C6E68]">Resume</span>
              <span className={`font-medium ${overview.resume_uploaded ? "text-[#0B5D40]" : "text-[#6B7B75]"}`}>
                {overview.resume_uploaded ? `${overview.resume_count} uploaded` : "Not uploaded"}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#EFEAE0]">
              <span className="text-[#5C6E68]">Skills listed</span>
              <span className="font-medium text-[#122620]">{overview.skills_count}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#EFEAE0]">
              <span className="text-[#5C6E68]">Roadmap progress</span>
              <span className="font-medium text-[#122620]">
                {overview.roadmap_progress_pct !== null ? `${overview.roadmap_progress_pct}%` : "Not started"}
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[#5C6E68]">Mock interviews</span>
              <span className="font-medium text-[#122620]">
                {overview.interview_attempts > 0
                  ? `${overview.interview_attempts} (avg ${overview.avg_interview_score})`
                  : "No attempts"}
              </span>
            </div>
          </div>
          <p className="mt-4 text-[11px] text-[#6B7B75]">
            Composite readiness scores are intentionally omitted until verified placement records are linked.
          </p>
        </Card>
      </div>

      {/* Recommendations + Upcoming Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card title="Recommendations" subtitle="Explainable next steps based on your actual records">
          {recommendations.length > 0 ? (
            <div className="space-y-2.5">
              {recommendations.map((rec, idx) => (
                <button
                  key={`${rec.type}-${idx}`}
                  onClick={() => onNavigate(rec.action_tab as StudentTab)}
                  className="w-full text-left p-3.5 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] hover:border-[#0F6B5B] transition-colors flex items-start justify-between gap-3"
                >
                  <div>
                    <p className="text-[13px] font-semibold text-[#122620]">{rec.title}</p>
                    <p className="text-[12px] text-[#5C6E68] mt-0.5">{rec.reason}</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0F6B5B] flex-shrink-0 mt-0.5" />
                </button>
              ))}
            </div>
          ) : (
            <EmptyState title="You're all caught up" description="No pending recommendations based on your current records." />
          )}
        </Card>

        <Card
          title="Upcoming Activities"
          subtitle="Deadlines and campus notifications"
          action={
            <button onClick={() => onNavigate("notifications")} className="text-[12px] font-medium text-[#0F6B5B] hover:underline">
              See all
            </button>
          }
        >
          {upcoming_activities.length > 0 ? (
            <div className="space-y-2.5">
              {upcoming_activities.map((n) => (
                <div key={n.id} className="p-3 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold text-[#122620] truncate">{n.title}</p>
                    <span className="text-[10.5px] font-semibold uppercase text-[#0F6B5B]">{n.category}</span>
                  </div>
                  <p className="text-[12px] text-[#5C6E68] mt-0.5">{n.message}</p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No upcoming activities" description="No academic deadlines, assessments, or notifications are recorded yet." />
          )}
        </Card>
      </div>

      {/* Recorded Subjects & Attendance */}
      {(academics.subjects.length > 0 || academics.attendance.length > 0 || recent_attempts.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {academics.subjects.length > 0 && (
            <Card
              title="Recent Subject Performance"
              subtitle="Latest recorded marks and grade points"
              action={
                <button onClick={() => onNavigate("academics")} className="text-[12px] font-medium text-[#0F6B5B] hover:underline">
                  Manage
                </button>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="border-b border-[#DDD6C8] text-left text-[#5C6E68]">
                      <th className="py-1.5 pr-2">Sem</th>
                      <th className="py-1.5 pr-2">Subject</th>
                      <th className="py-1.5 pr-2">Internal</th>
                      <th className="py-1.5">GP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {academics.subjects.map((r) => (
                      <tr key={r.id} className="border-b border-[#EFEAE0]">
                        <td className="py-2 pr-2">{r.semester}</td>
                        <td className="py-2 pr-2 font-medium text-[#122620]">{r.subject_code} · {r.subject_name}</td>
                        <td className="py-2 pr-2">{r.internal_marks ?? "—"}</td>
                        <td className="py-2 font-semibold">{r.grade_point ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {academics.attendance.length > 0 && (
            <Card
              title="Subject Attendance Summary"
              subtitle="Recorded classes attended per subject"
              action={
                <button onClick={() => onNavigate("academics")} className="text-[12px] font-medium text-[#0F6B5B] hover:underline">
                  Manage
                </button>
              }
            >
              <div className="space-y-2.5">
                {academics.attendance.map((a) => (
                  <div key={a.id} className="text-[12.5px]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium text-[#122620]">Sem {a.semester} · {a.subject_name}</span>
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
            </Card>
          )}

          {recent_attempts.length > 0 && (
            <Card
              title="Recent Mock Interviews"
              subtitle="Latest simulated rubric practice scores"
              className={academics.subjects.length > 0 && academics.attendance.length > 0 ? "lg:col-span-2" : ""}
              action={
                <button onClick={() => onNavigate("interviews")} className="text-[12px] font-medium text-[#0F6B5B] hover:underline">
                  Practice
                </button>
              }
            >
              <div className="space-y-2">
                {recent_attempts.map((a) => (
                  <div key={a.id} className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3] flex items-center justify-between gap-3 text-[12.5px]">
                    <div className="min-w-0">
                      <span className="text-[10.5px] font-semibold uppercase text-[#0F6B5B] mr-2">{a.category}</span>
                      <span className="font-medium text-[#122620]">{a.question_text}</span>
                    </div>
                    <span className="font-semibold text-[#122620] flex-shrink-0">{a.rubric_score}/{a.max_score}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Quick Access */}
      <Card title="Quick Access" subtitle="Direct navigation to all six student modules">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {quickModules.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                onClick={() => onNavigate(m.id)}
                className="flex items-center gap-3 p-3.5 rounded-lg border border-[#E5DFD3] bg-white hover:border-[#0F6B5B] hover:bg-[#FAF8F4] transition-colors text-left"
              >
                <div className="w-9 h-9 rounded-lg bg-[#E3F2EE] text-[#0F6B5B] flex items-center justify-center flex-shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[#122620] truncate">{m.title}</p>
                  <p className="text-[11.5px] text-[#5C6E68] truncate">{m.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </Card>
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
    bio: "",
  });
  const [newSkill, setNewSkill] = useState("");
  const [newProf, setNewProf] = useState<"beginner" | "intermediate" | "advanced">("intermediate");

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
        bio: p.bio || "",
      });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Failed to load profile.") });
    } finally {
      setLoading(false);
    }
  }, []);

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
        bio: form.bio || null,
      });
      setProfile(updated);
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

  return (
    <div className="space-y-5">
      <StatusBanner banner={banner} onClose={() => setBanner(null)} />
      <Card
        title="Student Profile"
        subtitle={`Signed in as ${profile?.username}${profile?.email ? ` · ${profile.email}` : ""}`}
        action={
          <button
            onClick={onOpenAccountSettings}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12px] font-medium text-[#3E524C] hover:bg-[#FAF8F4]"
          >
            <Settings className="w-3.5 h-3.5" /> Password & Sessions
          </button>
        }
      >
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            { key: "full_name", label: "Full Name", type: "text" },
            { key: "department", label: "Department", type: "text" },
            { key: "roll_number", label: "Roll Number", type: "text" },
            { key: "phone", label: "Phone", type: "text" },
            { key: "year", label: "Year (1–6)", type: "number" },
            { key: "semester", label: "Semester (1–12)", type: "number" },
            { key: "academic_period", label: "Academic Period (e.g., 2026–27 Odd)", type: "text" },
            { key: "current_cgpa", label: "Current CGPA (0–10)", type: "number" },
          ].map((f) => (
            <label key={f.key} className="block">
              <span className="text-[12px] font-medium text-[#3E524C]">{f.label}</span>
              <input
                type={f.type}
                step={f.key === "current_cgpa" ? "0.01" : undefined}
                value={form[f.key as keyof typeof form]}
                onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white focus:outline-none focus:border-[#0F6B5B]"
              />
            </label>
          ))}
          <label className="block sm:col-span-2">
            <span className="text-[12px] font-medium text-[#3E524C]">Career Goal</span>
            <input
              type="text"
              value={form.career_goal}
              onChange={(e) => setForm((prev) => ({ ...prev, career_goal: e.target.value }))}
              placeholder="e.g., Software Engineer, AI / ML Engineer, Full-Stack Developer"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white focus:outline-none focus:border-[#0F6B5B]"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-[12px] font-medium text-[#3E524C]">Short Bio</span>
            <textarea
              rows={2}
              value={form.bio}
              onChange={(e) => setForm((prev) => ({ ...prev, bio: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white focus:outline-none focus:border-[#0F6B5B]"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-medium hover:bg-[#0B5346] disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save profile"}
            </button>
          </div>
        </form>
      </Card>

      <Card title="Technical & Soft Skills" subtitle="Used for personalized learning roadmaps and skill-gap tracking">
        <form onSubmit={handleAddSkill} className="flex flex-col sm:flex-row gap-2 mb-4">
          <input
            type="text"
            value={newSkill}
            onChange={(e) => setNewSkill(e.target.value)}
            placeholder="Add a skill (e.g., Python, SQL, Docker)"
            className="flex-1 px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] focus:outline-none focus:border-[#0F6B5B]"
          />
          <select
            value={newProf}
            onChange={(e) => setNewProf(e.target.value as "beginner" | "intermediate" | "advanced")}
            className="px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
          >
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
          <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#122620] text-[#F4F1EA] text-[13px] font-medium">
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </form>

        {profile?.skills && profile.skills.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {profile.skills.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#FAF8F4] border border-[#DDD6C8] text-[12.5px]">
                <span className="font-medium text-[#122620]">{s.skill_name}</span>
                <span className="text-[11px] text-[#5C6E68] capitalize">{s.proficiency}</span>
                <button onClick={() => handleRemoveSkill(s.id)} className="text-[#6B7B75] hover:text-[#962626]" aria-label={`Remove ${s.skill_name}`}>
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <EmptyState title="No skills added yet" description="Add your current technical or soft skills to unlock accurate gap analysis." />
        )}
      </Card>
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
          <input required placeholder="Code (e.g. CS301)" value={recForm.subject_code} onChange={(e) => setRecForm((p) => ({ ...p, subject_code: e.target.value }))} className="px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]" />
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
                  <p className="text-[13px] font-semibold text-[#122620] truncate">{r.original_filename}</p>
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Extracted Profile Details" subtitle="Parsed locally from your selected resume">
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

          <Card title="Job Description Alignment" subtitle="Heuristic keyword match — not an official ATS score">
            <div className="space-y-3">
              <label className="block">
                <span className="text-[12px] font-medium text-[#3E524C]">Target Company (optional)</span>
                <select
                  value={selectedCompany}
                  onChange={(e) => setSelectedCompany(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
                >
                  <option value="">None (use pasted JD only)</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} — {c.target_role}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[12px] font-medium text-[#3E524C]">Paste Job Description (optional)</span>
                <textarea
                  rows={4}
                  value={jobDesc}
                  onChange={(e) => setJobDesc(e.target.value)}
                  placeholder="Paste role requirements to compare skills locally…"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]"
                />
              </label>
              <button
                onClick={handleAnalyze}
                disabled={analyzing}
                className="w-full py-2 rounded-lg bg-[#122620] text-[#F4F1EA] text-[13px] font-medium disabled:opacity-60"
              >
                {analyzing ? "Analyzing…" : "Run local alignment analysis"}
              </button>

              {active.last_analysis && (
                <div className="mt-4 p-4 rounded-lg border border-[#DDD6C8] bg-[#FAF8F4] space-y-2.5 text-[12.5px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#122620]">{active.last_analysis.target}</span>
                    <span className="text-[16px] font-bold text-[#0F6B5B]">{active.last_analysis.keyword_coverage_pct}%</span>
                  </div>
                  <p className="text-[11px] text-[#6B7B75]">{active.last_analysis.score_label}</p>
                  {active.last_analysis.missing_keywords.length > 0 && (
                    <p className="text-[#8A4F07]">
                      <strong>Missing keywords:</strong> {active.last_analysis.missing_keywords.join(", ")}
                    </p>
                  )}
                  {active.last_analysis.suggestions.length > 0 && (
                    <ul className="list-disc pl-5 space-y-1 text-[#3E524C]">
                      {active.last_analysis.suggestions.map((s, i) => <li key={i}>{s}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </Card>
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

  const toggleStatus = async (id: string, status: "pending" | "in_progress" | "completed") => {
    await studentApi.updateRoadmapItem(id, status);
    await load();
  };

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
          <button onClick={handleGenerate} disabled={generating} className="px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-medium hover:bg-[#0B5346] disabled:opacity-60">
            {generating ? "Generating…" : data?.roadmap ? "Regenerate" : "Generate roadmap"}
          </button>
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
      </Card>

      {data && data.items.length > 0 ? (
        <div className="space-y-2.5">
          {data.items.map((item) => (
            <div key={item.id} className="bg-white border border-[#DDD6C8] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FAF8F4] border border-[#DDD6C8] text-[#3E524C]">
                    Week {item.target_week}
                  </span>
                  <span className="text-[11.5px] font-medium text-[#0F6B5B]">{item.domain}</span>
                  {item.is_skill_gap && (
                    <span className="px-2 py-0.5 rounded text-[10.5px] font-semibold bg-[#FDF2DF] text-[#8A4F07]">Skill Gap</span>
                  )}
                </div>
                <p className={`text-[13.5px] font-semibold mt-1 ${item.status === "completed" ? "line-through text-[#6B7B75]" : "text-[#122620]"}`}>
                  {item.topic}
                </p>
              </div>
              <select
                value={item.status}
                onChange={(e) => toggleStatus(item.id, e.target.value as "pending" | "in_progress" | "completed")}
                className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12.5px] bg-white self-start sm:self-center"
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          ))}
        </div>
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
  const [category, setCategory] = useState("all");
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [selected, setSelected] = useState<InterviewQuestion | null>(null);
  const [answer, setAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [latest, setLatest] = useState<InterviewAttempt | null>(null);
  const [history, setHistory] = useState<InterviewAttempt[]>([]);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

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

  useEffect(() => {
    loadQuestions(category);
  }, [category, loadQuestions]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || answer.trim().length < 5) return;
    setSubmitting(true);
    setBanner(null);
    try {
      const attempt = await studentApi.submitInterviewAttempt(selected.id, answer.trim());
      setLatest(attempt);
      setAnswer("");
      await loadHistory();
      setBanner({ type: "success", text: "Practice answer evaluated using transparent rubric criteria." });
    } catch (err) {
      setBanner({ type: "error", text: formatError(err, "Submission failed.") });
    } finally {
      setSubmitting(false);
    }
  };

  const categories = ["all", "dsa", "dbms", "os", "cn", "oops", "technical", "hr"];

  return (
    <div className="space-y-5">
      <StatusBanner banner={banner} onClose={() => setBanner(null)} />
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
        <Card title="Practice Questions" className="lg:col-span-1">
          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {questions.map((q) => (
              <button
                key={q.id}
                onClick={() => {
                  setSelected(q);
                  setLatest(null);
                }}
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

        <Card title="Answer & Rubric Feedback" subtitle="Simulated practice scores do not represent actual recruiter decisions." className="lg:col-span-2">
          {selected ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]">
                <p className="text-[14px] font-semibold text-[#122620]">{selected.question}</p>
                <ul className="mt-2 list-disc pl-5 text-[12px] text-[#5C6E68] space-y-0.5">
                  {selected.criteria.map((c, i) => <li key={i}>{c}</li>)}
                </ul>
              </div>
              <form onSubmit={handleSubmit} className="space-y-3">
                <textarea
                  required
                  rows={5}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Write your structured answer here…"
                  className="w-full px-3 py-2.5 rounded-lg border border-[#DDD6C8] text-[13px] focus:outline-none focus:border-[#0F6B5B]"
                />
                <button
                  type="submit"
                  disabled={submitting || answer.trim().length < 5}
                  className="px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-medium hover:bg-[#0B5346] disabled:opacity-60"
                >
                  {submitting ? "Evaluating…" : "Submit answer for feedback"}
                </button>
              </form>

              {latest && (
                <div className="p-4 rounded-lg border border-[#B7DEC9] bg-[#F3FAF8] space-y-2.5 text-[12.5px]">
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
                  <p className="text-[11px] text-[#5C6E68]">{latest.feedback.evaluation_note}</p>
                </div>
              )}
            </div>
          ) : (
            <EmptyState title="Select a question" description="Choose a question from the list to begin practicing." />
          )}
        </Card>
      </div>

      <Card title="Previous Attempt History" subtitle="Persisted across sessions for your student account">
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
          <EmptyState title="No attempts yet" description="Submit your first practice answer above to build your interview history." />
        )}
      </Card>
    </div>
  );
}
