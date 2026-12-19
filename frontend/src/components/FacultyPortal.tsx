import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  CheckCircle2,
  Compass,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  RefreshCw,
  Send,
  Settings,
  Target,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AuraLogo } from "./AuraLogo";
import { FacultyAttendance } from "./FacultyAttendance";
import { ProfileSettingsModal } from "./ProfileSettingsModal";
import { useAuth } from "../context/AuthContext";
import {
  facultyApi,
  type FacultyAcademicAnalytics,
  type FacultyDashboardData,
  type FacultyGoalItem,
  type FacultyInterviewItem,
  type FacultyLearningRow,
  type FacultyMentorshipSession,
  type FacultyNotification,
  type FacultyPlacementOverview,
  type FacultyResumeItem,
  type FacultyRosterStudent,
  type FacultyWarningItem,
  type Student360Data,
} from "../services/facultyApi";

type FacultyTab =
  | "dashboard"
  | "notifications"
  | "student360"
  | "warnings"
  | "academics"
  | "learning"
  | "placement"
  | "resumes"
  | "interviews"
  | "mentorship"
  | "goals"
  | "assistant";

const SIDEBAR_GROUPS: {
  heading: string;
  items: { id: FacultyTab; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    heading: "OVERVIEW",
    items: [
      { id: "dashboard", label: "Faculty Dashboard", icon: LayoutDashboard },
      { id: "notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    heading: "STUDENT INTELLIGENCE",
    items: [
      { id: "student360", label: "Student 360° Profile", icon: UserCheck },
      { id: "warnings", label: "Early Warning System", icon: AlertTriangle },
    ],
  },
  {
    heading: "ACADEMIC MANAGEMENT",
    items: [
      { id: "academics", label: "Class & Academic Analytics", icon: BarChart3 },
      { id: "learning", label: "Learning Progress & Guidance", icon: Compass },
    ],
  },
  {
    heading: "CAREER DEVELOPMENT",
    items: [
      { id: "placement", label: "Placement Monitoring", icon: Briefcase },
      { id: "resumes", label: "Resume Review & Feedback", icon: FileText },
      { id: "interviews", label: "Mock Interview Evaluation", icon: Mic },
    ],
  },
  {
    heading: "STUDENT DEVELOPMENT",
    items: [
      { id: "mentorship", label: "Smart Mentorship", icon: Users },
      { id: "goals", label: "Student Goal Monitoring", icon: Target },
    ],
  },
  {
    heading: "AI WORKSPACE",
    items: [
      { id: "assistant", label: "AI Faculty Assistant", icon: MessageSquare },
    ],
  },
];

function errText(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { detail?: string } }; message?: string };
  return e?.response?.data?.detail || e?.message || fallback;
}

function Card({ title, subtitle, action, children, className = "" }: { title?: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`bg-white border border-[#DDD6C8] rounded-xl p-5 shadow-sm ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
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

function Empty({ title, desc, action }: { title: string; desc: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-[#DDD6C8] bg-[#FAF8F4] px-6 py-8 text-center">
      <p className="text-[14px] font-semibold text-[#122620]">{title}</p>
      <p className="text-[12.5px] text-[#5C6E68] mt-1 max-w-md mx-auto">{desc}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

function Banner({ banner, onClose }: { banner: { type: "success" | "error"; text: string } | null; onClose: () => void }) {
  if (!banner) return null;
  const ok = banner.type === "success";
  return (
    <div
      className="flex items-start justify-between gap-2 px-4 py-3 rounded-lg text-[13px] mb-5"
      style={{
        background: ok ? "#E3F4ED" : "#FBEAEA",
        border: `1px solid ${ok ? "#B7DEC9" : "#EBC2C2"}`,
        color: ok ? "#0B5D40" : "#962626",
      }}
    >
      <span className="flex items-start gap-2">
        {ok ? <CheckCircle2 className="w-4 h-4 mt-0.5" /> : <AlertCircle className="w-4 h-4 mt-0.5" />}
        {banner.text}
      </span>
      <button onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
    </div>
  );
}

export function FacultyPortal() {
  const { operator, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<FacultyTab>("dashboard");
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const navigate = (tab: FacultyTab, studentId?: string) => {
    if (studentId) setSelectedStudentId(studentId);
    setActiveTab(tab);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  };

  const renderSidebar = () => (
    <div className="flex flex-col h-full bg-white border-r border-[#DDD6C8]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#DDD6C8]">
        <button onClick={() => navigate("dashboard")} className="flex items-center gap-2">
          <AuraLogo size={26} withWordmark />
        </button>
        <button onClick={() => setMobileOpen(false)} className="lg:hidden p-1.5 rounded-md hover:bg-[#ECE7DC]" aria-label="Close menu">
          <X className="w-4 h-4 text-[#122620]" />
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Faculty navigation">
        {SIDEBAR_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="px-3 mb-1.5 text-[10.5px] font-semibold tracking-[0.08em] text-[#6B7B75]">{group.heading}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors text-left"
                    style={{
                      background: active ? "#E3F2EE" : "transparent",
                      color: active ? "#0F6B5B" : "#3E524C",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" />
                    <span className="truncate">{item.label}</span>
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
            {(operator?.full_name || operator?.username || "F")[0].toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-[#122620] truncate">{operator?.full_name || operator?.username}</p>
            <p className="text-[11px] text-[#0F6B5B] font-medium">Faculty Portal</p>
          </div>
        </div>
        <button onClick={logout} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-[12.5px] font-medium border border-[#DDD6C8] text-[#3E524C] hover:bg-[#FBEAEA] hover:text-[#962626] hover:border-[#EBC2C2]">
          <LogOut className="w-3.5 h-3.5" /> Sign out
        </button>
      </div>
    </div>
  );

  const pageTitle = SIDEBAR_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeTab)?.label ?? "Faculty Dashboard";

  return (
    <div className="min-h-screen flex bg-[#F4F1EA] text-[#122620]">
      <aside className="hidden lg:block w-64 flex-shrink-0 sticky top-0 h-screen">{renderSidebar()}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[82vw] h-full shadow-xl">{renderSidebar()}</div>
          <div className="flex-1 bg-black/30" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-40 w-full h-16 px-4 sm:px-6 bg-white/95 backdrop-blur-md border-b border-[#DDD6C8] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden p-2 rounded-lg border border-[#DDD6C8] bg-white" aria-label="Open menu">
              <Menu className="w-4 h-4 text-[#122620]" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[16px] font-semibold text-[#122620] truncate">{pageTitle}</h1>
              <p className="text-[11px] text-[#5C6E68] hidden sm:block">AURA Faculty Intelligence & Student Development</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => navigate("notifications")} className="p-2 rounded-lg border border-[#DDD6C8] bg-white hover:bg-[#FAF8F4]" aria-label="Notifications">
              <Bell className="w-4 h-4 text-[#3E524C]" />
            </button>
            <button onClick={() => setSettingsOpen(true)} className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white hover:bg-[#FAF8F4] text-[12.5px] font-medium text-[#3E524C]">
              <Settings className="w-3.5 h-3.5" /> Account
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeTab === "dashboard" && <DashboardView onNavigate={navigate} />}
          {activeTab === "notifications" && <NotificationsView />}
          {activeTab === "student360" && <Student360View initialStudentId={selectedStudentId} />}
          {activeTab === "warnings" && <WarningsView />}
          {activeTab === "academics" && <AcademicsView />}
          {activeTab === "learning" && <LearningView />}
          {activeTab === "placement" && <PlacementView />}
          {activeTab === "resumes" && <ResumesView />}
          {activeTab === "interviews" && <InterviewsView />}
          {activeTab === "mentorship" && <MentorshipView />}
          {activeTab === "goals" && <GoalsView />}
          {activeTab === "assistant" && <AssistantView />}
        </main>
      </div>
      <ProfileSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

/* ── 1. DASHBOARD ──────────────────────────────────────────────────────────── */
function DashboardView({ onNavigate }: { onNavigate: (tab: FacultyTab, sid?: string) => void }) {
  const [data, setData] = useState<FacultyDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await facultyApi.getDashboard());
    } catch (e) {
      setError(errText(e, "Failed to load faculty dashboard."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div className="py-12 text-center text-[13px] text-[#5C6E68]">Loading faculty overview…</div>;
  if (error || !data) return <Card><Empty title="Could not load dashboard" desc={error || "Unexpected error."} action={<button onClick={load} className="px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px]">Retry</button>} /></Card>;

  const s = data.summary;
  const kpis: { label: string; value: string; tab: FacultyTab }[] = [
    { label: "Assigned Students", value: String(s.assigned_students), tab: "student360" },
    { label: "Avg CGPA", value: s.avg_cgpa !== null ? s.avg_cgpa.toFixed(2) : "Not yet available", tab: "academics" },
    { label: "Avg Attendance", value: s.avg_attendance_pct !== null ? `${s.avg_attendance_pct}%` : "Not yet available", tab: "academics" },
    { label: "Active Warnings", value: String(s.active_warnings), tab: "warnings" },
    { label: "Pending Resume Reviews", value: String(s.pending_resume_reviews), tab: "resumes" },
    { label: "Pending Evaluations", value: String(s.pending_interview_evaluations), tab: "interviews" },
    { label: "Goals Completed", value: s.goals_total > 0 ? `${s.goals_completed}/${s.goals_total}` : "No goals yet", tab: "goals" },
    { label: "Upcoming Meetings", value: String(s.upcoming_meetings), tab: "mentorship" },
  ];

  return (
    <div className="space-y-5">
      <Card
        title={`Welcome, ${data.faculty.full_name}`}
        subtitle={`${data.faculty.department || "Faculty Member"} · ${s.assigned_courses} assigned course(s)`}
        action={<button onClick={load} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12px]"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>}
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {kpis.map((k) => (
            <button key={k.label} onClick={() => onNavigate(k.tab)} className="text-left p-3.5 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3] hover:border-[#0F6B5B] transition-colors">
              <p className="text-[11.5px] text-[#5C6E68]">{k.label}</p>
              <p className="text-[19px] font-semibold text-[#122620] mt-1">{k.value}</p>
            </button>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card title="Assigned Students" subtitle="Click any student to open their 360° profile" action={<button onClick={() => onNavigate("student360")} className="text-[12px] font-medium text-[#0F6B5B] hover:underline">Manage roster</button>}>
          {data.students.length === 0 ? (
            <Empty title="No assigned students yet" desc="Open Student 360° Profile to assign student accounts to your faculty roster." action={<button onClick={() => onNavigate("student360")} className="px-4 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12.5px]">Assign Students</button>} />
          ) : (
            <div className="space-y-2">
              {data.students.map((st) => (
                <button key={st.id} onClick={() => onNavigate("student360", st.id)} className="w-full text-left p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3] hover:border-[#0F6B5B] flex items-center justify-between gap-3 text-[13px]">
                  <div>
                    <p className="font-semibold text-[#122620]">{st.name}</p>
                    <p className="text-[11.5px] text-[#5C6E68]">{st.department || st.username}</p>
                  </div>
                  <div className="text-right text-[12px]">
                    <p>CGPA: <strong>{st.cgpa ?? "N/A"}</strong></p>
                    <p className="text-[#5C6E68]">Att: {st.attendance_pct !== null ? `${st.attendance_pct}%` : "N/A"}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card title="Upcoming Mentorship Meetings" subtitle="Scheduled sessions with your mentees">
          {data.upcoming_sessions.length === 0 ? (
            <Empty title="No upcoming meetings" desc="Schedule mentorship sessions under Smart Mentorship." />
          ) : (
            <div className="space-y-2">
              {data.upcoming_sessions.map((m) => (
                <div key={m.id} className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3] text-[12.5px]">
                  <p className="font-semibold text-[#122620]">{m.student_name} — {m.agenda}</p>
                  <p className="text-[#5C6E68] mt-0.5">{m.scheduled_at ? new Date(m.scheduled_at).toLocaleString() : "TBD"}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ── 2. NOTIFICATIONS ──────────────────────────────────────────────────────── */
function NotificationsView() {
  const [items, setItems] = useState<FacultyNotification[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    facultyApi.getNotifications().then(setItems).finally(() => setLoading(false));
  }, []);
  return (
    <Card title="Faculty Notifications" subtitle="Computed live from pending reviews, active warnings, goals awaiting review, and scheduled meetings">
      {loading ? <p className="text-[13px] text-[#5C6E68] py-8 text-center">Loading…</p> : items.length === 0 ? (
        <Empty title="No pending notifications" desc="All assigned student workflows are up to date." />
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <div key={n.id} className="p-3.5 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13.5px] font-semibold text-[#122620]">{n.title}</p>
                <span className="text-[10.5px] font-semibold uppercase px-2 py-0.5 rounded bg-[#E3F2EE] text-[#0F6B5B]">{n.category}</span>
              </div>
              <p className="text-[12.5px] text-[#5C6E68] mt-1">{n.message}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ── 3. STUDENT 360° PROFILE + ROSTER ASSIGNMENT ──────────────────────────── */
function Student360View({ initialStudentId }: { initialStudentId: string }) {
  const [roster, setRoster] = useState<FacultyRosterStudent[]>([]);
  const [selectedId, setSelectedId] = useState(initialStudentId);
  const [profile, setProfile] = useState<Student360Data | null>(null);
  const [courseName, setCourseName] = useState("");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadRoster = useCallback(async () => {
    const r = await facultyApi.getRoster();
    setRoster(r);
    const assigned = r.filter((x) => x.is_assigned);
    if (!selectedId && assigned.length > 0) setSelectedId(assigned[0].id);
  }, [selectedId]);

  useEffect(() => { loadRoster(); }, [loadRoster]);

  useEffect(() => {
    if (!selectedId) { setProfile(null); return; }
    facultyApi.getStudent360(selectedId).then(setProfile).catch(() => setProfile(null));
  }, [selectedId]);

  const toggleAssign = async (st: FacultyRosterStudent) => {
    try {
      if (st.is_assigned && st.assignment_id) {
        await facultyApi.unassignStudent(st.assignment_id);
        if (selectedId === st.id) setSelectedId("");
        setBanner({ type: "success", text: `Unassigned ${st.full_name}.` });
      } else {
        await facultyApi.assignStudent(st.id, courseName.trim() || undefined);
        setSelectedId(st.id);
        setBanner({ type: "success", text: `Assigned ${st.full_name} to your roster.` });
      }
      await loadRoster();
    } catch (e) {
      setBanner({ type: "error", text: errText(e, "Assignment action failed.") });
    }
  };

  const assigned = roster.filter((r) => r.is_assigned);
  return (
    <div className="space-y-5">
      <StatusBannerOrNull banner={banner} onClose={() => setBanner(null)} />
      <Card title="Student Roster & Assignments" subtitle="Faculty can only access 360° profiles of assigned students">
        <div className="mb-3">
          <input placeholder="Optional course label when assigning (e.g., CS501 DBMS)" value={courseName} onChange={(e) => setCourseName(e.target.value)} className="w-full sm:w-80 px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12.5px]" />
        </div>
        {roster.length === 0 ? <Empty title="No student accounts found" desc="No active student accounts exist yet." /> : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {roster.map((st) => (
              <div key={st.id} className="p-3 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] flex items-center justify-between gap-2 text-[12.5px]">
                <button onClick={() => st.is_assigned && setSelectedId(st.id)} className="text-left min-w-0">
                  <p className="font-semibold text-[#122620] truncate">{st.full_name}</p>
                  <p className="text-[11px] text-[#5C6E68] truncate">{st.department || st.username}</p>
                </button>
                <button onClick={() => toggleAssign(st)} className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium flex-shrink-0 ${st.is_assigned ? "border border-[#DDD6C8] bg-white text-[#962626]" : "bg-[#0F6B5B] text-white"}`}>
                  {st.is_assigned ? "Unassign" : "Assign"}
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {assigned.length > 0 && profile && (
        <Card title={`Student 360° — ${profile.basic.full_name}`} subtitle={`${profile.basic.department || "Department N/A"} · Roll: ${profile.basic.roll_number || "N/A"} · Goal: ${profile.basic.career_goal || "Not set"}`}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-[12.5px]">
            <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]"><p className="text-[#5C6E68]">CGPA</p><p className="text-[18px] font-semibold">{profile.academics.cgpa ?? "N/A"}</p></div>
            <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]"><p className="text-[#5C6E68]">Attendance</p><p className="text-[18px] font-semibold">{profile.academics.attendance_pct !== null ? `${profile.academics.attendance_pct}%` : "N/A"}</p></div>
            <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]"><p className="text-[#5C6E68]">Resumes</p><p className="text-[18px] font-semibold">{profile.resumes.length}</p></div>
            <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]"><p className="text-[#5C6E68]">Warnings</p><p className="text-[18px] font-semibold">{profile.warnings.filter((w) => w.status === "active").length}</p></div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12.5px]">
            <div>
              <p className="font-semibold text-[#122620] mb-1.5">Technical Skills ({profile.skills.length})</p>
              <div className="flex flex-wrap gap-1.5">{profile.skills.length ? profile.skills.map((sk) => <span key={sk.id} className="px-2 py-0.5 rounded bg-[#E3F2EE] text-[#0F6B5B]">{sk.skill_name} ({sk.proficiency})</span>) : <span className="text-[#6B7B75]">None listed.</span>}</div>
            </div>
            <div>
              <p className="font-semibold text-[#122620] mb-1.5">Active Goals ({profile.goals.length})</p>
              {profile.goals.length ? profile.goals.map((g) => <p key={g.id} className="text-[#3E524C]">• {g.title} — {g.status} ({g.progress_pct}%)</p>) : <span className="text-[#6B7B75]">No goals created yet.</span>}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function StatusBannerOrNull({ banner, onClose }: { banner: { type: "success" | "error"; text: string } | null; onClose: () => void }) {
  return <Banner banner={banner} onClose={onClose} />;
}

/* ── 4. ACADEMIC ANALYTICS + EXISTING ATTENDANCE ──────────────────────────── */
function AcademicsView() {
  const [data, setData] = useState<FacultyAcademicAnalytics | null>(null);
  useEffect(() => { facultyApi.getAcademicAnalytics().then(setData).catch(() => setData(null)); }, []);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card title="Subject-wise Average Internal Marks" subtitle="Computed from assigned students' recorded marks">
          {data && data.subject_averages.some((s) => s.avg_internal !== null) ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.subject_averages}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                  <XAxis dataKey="subject_code" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="avg_internal" fill="#0F6B5B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty title="No subject records yet" desc="Assign students and record subject marks to visualize averages." />}
        </Card>
        <Card title="Attendance Distribution" subtitle="Assigned students grouped by threshold">
          {data && data.students.length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.attendance_distribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                  <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#B4690E" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty title="No assigned students" desc="Attendance distribution appears once students are assigned." />}
        </Card>
      </div>
      <FacultyAttendance />
    </div>
  );
}

/* ── 5. EARLY WARNING SYSTEM ──────────────────────────────────────────────── */
function WarningsView() {
  const [items, setItems] = useState<FacultyWarningItem[]>([]);
  const [note, setNote] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const load = useCallback(async () => { setItems(await facultyApi.getWarnings()); }, []);
  useEffect(() => { load(); }, [load]);

  const runScan = async () => {
    const res = await facultyApi.evaluateWarnings();
    await load();
    setBanner({ type: "success", text: `Checked ${res.students_checked} assigned student(s); created ${res.created} new warning(s).` });
  };

  const act = async (id: string, action: string) => {
    const comment = (note[id] || "").trim() || `Marked ${action} by faculty.`;
    await facultyApi.reviewWarning(id, { action, comment });
    setNote((p) => ({ ...p, [id]: "" }));
    await load();
    setBanner({ type: "success", text: `Warning marked ${action}.` });
  };

  const intervene = async (w: FacultyWarningItem) => {
    const desc = (note[w.id] || "").trim() || w.recommended_action;
    await facultyApi.createIntervention({
      student_id: w.student_id,
      warning_id: w.id,
      title: `Support plan: ${w.category.toUpperCase()}`,
      description: desc,
    });
    setNote((p) => ({ ...p, [w.id]: "" }));
    setBanner({ type: "success", text: `Intervention created and ${w.student_name} notified.` });
  };

  return (
    <Card
      title="Student Early Warning System"
      subtitle="Explainable, human-controlled warnings based strictly on actual records"
      action={<button onClick={runScan} className="px-4 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12.5px] font-medium">Run Early Warning Scan</button>}
    >
      <Banner banner={banner} onClose={() => setBanner(null)} />
      {items.length === 0 ? <Empty title="No warnings found" desc="Run a scan to check assigned students' real attendance, CGPA, resume, and roadmap records." /> : (
        <div className="space-y-3">
          {items.map((w) => (
            <div key={w.id} className="p-4 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[#122620]">{w.student_name} — {w.category.toUpperCase()}</p>
                <span className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${w.severity === "high" ? "bg-[#FBEAEA] text-[#962626]" : "bg-[#FDF2DF] text-[#8A4F07]"}`}>{w.severity} · {w.status}</span>
              </div>
              <p className="text-[#3E524C] mt-1">{w.reason}</p>
              <p className="text-[12px] text-[#5C6E68] mt-1">Recommended: {w.recommended_action}</p>
              {w.reviews.length > 0 && (
                <div className="mt-2 pt-2 border-t border-[#E5DFD3] space-y-1 text-[11.5px] text-[#5C6E68]">
                  {w.reviews.map((rv) => <p key={rv.id}>• <strong className="uppercase">{rv.action}:</strong> {rv.comment}</p>)}
                </div>
              )}
              {w.status === "active" && (
                <div className="mt-3 space-y-2">
                  <input placeholder="Add review comment or intervention note…" value={note[w.id] || ""} onChange={(e) => setNote((p) => ({ ...p, [w.id]: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white text-[12.5px]" />
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => act(w.id, "reviewed")} className="px-3 py-1 rounded border border-[#DDD6C8] bg-white text-[12px]">Mark Reviewed</button>
                    <button onClick={() => intervene(w)} className="px-3 py-1 rounded bg-[#122620] text-[#F4F1EA] text-[12px]">Create Intervention</button>
                    <button onClick={() => act(w.id, "resolved")} className="px-3 py-1 rounded bg-[#0F6B5B] text-white text-[12px]">Resolve</button>
                    <button onClick={() => act(w.id, "dismissed")} className="px-3 py-1 rounded border border-[#EBC2C2] text-[#962626] bg-white text-[12px]">Dismiss</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ── 6. PLACEMENT MONITORING ──────────────────────────────────────────────── */
function PlacementView() {
  const [data, setData] = useState<FacultyPlacementOverview | null>(null);
  useEffect(() => { facultyApi.getPlacementOverview().then(setData); }, []);
  return (
    <div className="space-y-5">
      <Card title="Placement Monitoring" subtitle="Underlying eligibility criteria & preparation data (no arbitrary AI scores)">
        {!data || data.students.length === 0 ? <Empty title="No assigned students" desc="Assign students to monitor their placement readiness criteria." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead><tr className="border-b border-[#DDD6C8] text-left text-[#5C6E68]"><th className="py-2 pr-3">Student</th><th className="py-2 pr-3">CGPA</th><th className="py-2 pr-3">Att %</th><th className="py-2 pr-3">Resume</th><th className="py-2 pr-3">Interviews</th><th className="py-2">Skills</th></tr></thead>
              <tbody>
                {data.students.map((s) => (
                  <tr key={s.student_id} className="border-b border-[#EFEAE0]">
                    <td className="py-2.5 pr-3 font-medium text-[#122620]">{s.name}</td>
                    <td className="py-2.5 pr-3">{s.cgpa ?? "N/A"}</td>
                    <td className="py-2.5 pr-3">{s.attendance_pct !== null ? `${s.attendance_pct}%` : "N/A"}</td>
                    <td className="py-2.5 pr-3">{s.resume_uploaded ? "Uploaded" : "Missing"}</td>
                    <td className="py-2.5 pr-3">{s.interview_attempts > 0 ? `${s.interview_attempts} (avg ${s.avg_interview_score})` : "None"}</td>
                    <td className="py-2.5">{s.skills.length ? s.skills.join(", ") : "None"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {data && data.companies.length > 0 && (
        <Card title="Company Eligibility Criteria" subtitle="Reference requirements from the campus placement database">
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead><tr className="border-b border-[#DDD6C8] text-left text-[#5C6E68]"><th className="py-2 pr-3">Company</th><th className="py-2 pr-3">Role</th><th className="py-2 pr-3">Min GPA</th><th className="py-2 pr-3">Min Att %</th><th className="py-2 pr-3">Package</th><th className="py-2">Required Skills</th></tr></thead>
              <tbody>
                {data.companies.map((c) => (
                  <tr key={c.id} className="border-b border-[#EFEAE0]">
                    <td className="py-2.5 pr-3 font-medium text-[#122620]">{c.name}</td>
                    <td className="py-2.5 pr-3">{c.target_role}</td>
                    <td className="py-2.5 pr-3">{c.min_gpa}</td>
                    <td className="py-2.5 pr-3">{c.min_attendance}%</td>
                    <td className="py-2.5 pr-3">{c.package_lpa} LPA</td>
                    <td className="py-2.5">{c.required_skills.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

/* ── 7. RESUME REVIEW & FEEDBACK ──────────────────────────────────────────── */
function ResumesView() {
  const [items, setItems] = useState<FacultyResumeItem[]>([]);
  const [comment, setComment] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const load = useCallback(async () => { setItems(await facultyApi.getResumes()); }, []);
  useEffect(() => { load(); }, [load]);

  const submit = async (id: string, status: string) => {
    const txt = (comment[id] || "").trim();
    if (!txt) return;
    await facultyApi.reviewResume(id, { status, comments: txt });
    setComment((p) => ({ ...p, [id]: "" }));
    await load();
    setBanner({ type: "success", text: `Resume review saved (${status.replace("_", " ")}). Student notified.` });
  };

  return (
    <Card title="Resume Review & Feedback" subtitle="Faculty comments remain strictly separate from automated AI keyword analysis">
      <Banner banner={banner} onClose={() => setBanner(null)} />
      {items.length === 0 ? <Empty title="No submitted resumes" desc="Resumes uploaded by assigned students will appear here for review." /> : (
        <div className="space-y-4">
          {items.map((r) => (
            <div key={r.id} className="p-4 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] space-y-2 text-[12.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[#122620]">{r.student_name} — {r.original_filename}</p>
                <span className="px-2 py-0.5 rounded bg-[#E3F2EE] text-[#0F6B5B] text-[11px] font-semibold uppercase">{r.review_status.replace("_", " ")}</span>
              </div>
              <p className="text-[#5C6E68]">AI-extracted skills: {r.extracted_skills.join(", ") || "None"} · Missing sections: {r.missing_sections.join(", ") || "None"}</p>
              <textarea rows={2} placeholder="Write faculty feedback…" value={comment[r.id] || ""} onChange={(e) => setComment((p) => ({ ...p, [r.id]: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white" />
              <div className="flex flex-wrap gap-2">
                <button onClick={() => submit(r.id, "feedback_provided")} className="px-3 py-1.5 rounded bg-[#0F6B5B] text-white text-[12px]">Send Feedback</button>
                <button onClick={() => submit(r.id, "revision_requested")} className="px-3 py-1.5 rounded border border-[#EBC2C2] bg-white text-[#962626] text-[12px]">Request Revision</button>
                <button onClick={() => submit(r.id, "approved")} className="px-3 py-1.5 rounded bg-[#122620] text-[#F4F1EA] text-[12px]">Approve</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ── 8. MOCK INTERVIEW EVALUATION ─────────────────────────────────────────── */
function InterviewsView() {
  const [items, setItems] = useState<FacultyInterviewItem[]>([]);
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [topics, setTopics] = useState<Record<string, string>>({});
  const [scores, setScores] = useState<Record<string, { tech: number; ps: number; comm: number; logic: number; conf: number }>>({});
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const load = useCallback(async () => { setItems(await facultyApi.getInterviews()); }, []);
  useEffect(() => { load(); }, [load]);

  const getScore = (id: string) => scores[id] || { tech: 7, ps: 7, comm: 7, logic: 7, conf: 7 };
  const setScore = (id: string, key: "tech" | "ps" | "comm" | "logic" | "conf", val: number) => {
    setScores((p) => ({ ...p, [id]: { ...getScore(id), [key]: val } }));
  };

  const submit = async (id: string) => {
    const txt = (feedback[id] || "").trim();
    if (!txt) return;
    const sc = getScore(id);
    await facultyApi.evaluateInterview(id, {
      technical_score: sc.tech,
      problem_solving_score: sc.ps,
      communication_score: sc.comm,
      logical_thinking_score: sc.logic,
      confidence_score: sc.conf,
      feedback: txt,
      recommended_topics: (topics[id] || "").trim() || undefined,
    });
    setFeedback((p) => ({ ...p, [id]: "" }));
    setTopics((p) => ({ ...p, [id]: "" }));
    await load();
    setBanner({ type: "success", text: "Faculty interview evaluation submitted and student notified." });
  };

  return (
    <Card title="Mock Interview Evaluation" subtitle="Review student answers and score across 5 human rubric categories (0–10)">
      <Banner banner={banner} onClose={() => setBanner(null)} />
      {items.length === 0 ? <Empty title="No mock interview attempts" desc="Practice attempts from assigned students will appear here." /> : (
        <div className="space-y-4">
          {items.map((a) => {
            const sc = getScore(a.id);
            return (
              <div key={a.id} className="p-4 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] space-y-2.5 text-[12.5px]">
                <div className="flex justify-between gap-2"><p className="font-semibold text-[#122620]">{a.student_name} · {a.category.toUpperCase()}</p><span>AI Rubric: <strong>{a.rubric_score}/100</strong></span></div>
                <p className="text-[#3E524C]"><strong>Q:</strong> {a.question_text}</p>
                <p className="text-[#5C6E68]"><strong>Answer:</strong> {a.answer_text}</p>
                {a.evaluations.length > 0 && (
                  <div className="p-3 rounded bg-white border border-[#E5DFD3] space-y-1 text-[11.5px]">
                    {a.evaluations.map((ev) => (
                      <div key={ev.id}>
                        <p className="font-semibold text-[#0B5D40]">Faculty Score — Tech: {ev.technical_score} · Problem Solving: {ev.problem_solving_score} · Comm: {ev.communication_score} · Logic: {ev.logical_thinking_score} · Conf: {ev.confidence_score}</p>
                        <p className="text-[#3E524C]">{ev.feedback}</p>
                      </div>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {([
                    ["tech", "Technical"],
                    ["ps", "Problem Solving"],
                    ["comm", "Communication"],
                    ["logic", "Logical Thinking"],
                    ["conf", "Confidence"],
                  ] as const).map(([key, label]) => (
                    <label key={key} className="block text-[11px] text-[#5C6E68]">
                      {label}: <strong>{sc[key]}</strong>
                      <input type="number" min={0} max={10} step={0.5} value={sc[key]} onChange={(e) => setScore(a.id, key, Number(e.target.value))} className="mt-1 w-full px-2 py-1 rounded border border-[#DDD6C8] bg-white text-[12px]" />
                    </label>
                  ))}
                </div>
                <input placeholder="Recommended practice topics (optional)" value={topics[a.id] || ""} onChange={(e) => setTopics((p) => ({ ...p, [a.id]: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" />
                <textarea rows={2} placeholder="Write faculty evaluation feedback…" value={feedback[a.id] || ""} onChange={(e) => setFeedback((p) => ({ ...p, [a.id]: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white" />
                <button onClick={() => submit(a.id)} className="px-3.5 py-1.5 rounded bg-[#0F6B5B] text-white text-[12px] font-medium">Submit Faculty Evaluation</button>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/* ── 9. LEARNING PROGRESS & GUIDANCE ──────────────────────────────────────── */
function LearningView() {
  const [rows, setRows] = useState<FacultyLearningRow[]>([]);
  const [note, setNote] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const load = useCallback(async () => { setRows(await facultyApi.getLearning()); }, []);
  useEffect(() => { load(); }, [load]);

  const send = async (r: FacultyLearningRow) => {
    const txt = (note[r.student_id] || "").trim();
    if (!txt) return;
    await facultyApi.addGuidance({ student_id: r.student_id, roadmap_id: r.roadmap_id, recommendation: txt });
    setNote((p) => ({ ...p, [r.student_id]: "" }));
    await load();
    setBanner({ type: "success", text: "Learning guidance sent to student." });
  };

  return (
    <Card title="Learning Progress & Guidance" subtitle="Monitor roadmaps and share approved guidance notes">
      <Banner banner={banner} onClose={() => setBanner(null)} />
      {rows.length === 0 ? <Empty title="No assigned students" desc="Assign students to monitor their learning roadmaps." /> : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.student_id} className="p-4 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] space-y-2 text-[12.5px]">
              <div className="flex justify-between">
                <p className="font-semibold text-[#122620]">{r.student_name} — {r.career_goal || "No roadmap yet"}</p>
                <span>{r.progress_pct !== null ? `${r.progress_pct}% (${r.completed_count}/${r.total_count})` : "Not started"}</span>
              </div>
              <div className="flex gap-2">
                <input placeholder="Add recommendation or topic guidance…" value={note[r.student_id] || ""} onChange={(e) => setNote((p) => ({ ...p, [r.student_id]: e.target.value }))} className="flex-1 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" />
                <button onClick={() => send(r)} className="px-3 py-1.5 rounded bg-[#0F6B5B] text-white text-[12px]">Send</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ── 10. SMART MENTORSHIP ─────────────────────────────────────────────────── */
function MentorshipView() {
  const [roster, setRoster] = useState<FacultyRosterStudent[]>([]);
  const [sessions, setSessions] = useState<FacultyMentorshipSession[]>([]);
  const [studentId, setStudentId] = useState("");
  const [agenda, setAgenda] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([facultyApi.getRoster(), facultyApi.getMentorshipSessions()]);
    const assigned = r.filter((x) => x.is_assigned);
    setRoster(assigned);
    setSessions(s);
    if (!studentId && assigned.length > 0) setStudentId(assigned[0].id);
  }, [studentId]);

  useEffect(() => { load(); }, [load]);

  const schedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !agenda || !scheduledAt) return;
    await facultyApi.createMentorshipSession({
      student_id: studentId,
      scheduled_at: new Date(scheduledAt).toISOString(),
      agenda: agenda.trim(),
      private_notes: privateNotes.trim() || undefined,
    });
    setAgenda("");
    setPrivateNotes("");
    await load();
    setBanner({ type: "success", text: "Mentorship meeting scheduled. Private notes stay confidential to faculty." });
  };

  return (
    <div className="space-y-5">
      <Banner banner={banner} onClose={() => setBanner(null)} />
      <Card title="Schedule Mentorship Session" subtitle="Private faculty notes are strictly hidden from students">
        {roster.length === 0 ? <Empty title="No assigned mentees" desc="Assign students in Student 360° Profile before scheduling sessions." /> : (
          <form onSubmit={schedule} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
            <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white">{roster.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
            <input required type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white" />
            <input required placeholder="Meeting agenda" value={agenda} onChange={(e) => setAgenda(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white sm:col-span-2" />
            <textarea rows={2} placeholder="Private faculty notes (never shared with student)" value={privateNotes} onChange={(e) => setPrivateNotes(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white sm:col-span-2" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#0F6B5B] text-white font-medium w-fit">Schedule Session</button>
          </form>
        )}
      </Card>
      <Card title={`Mentorship Sessions (${sessions.length})`}>
        {sessions.length === 0 ? <Empty title="No sessions scheduled" desc="Scheduled mentorship meetings will appear here." /> : (
          <div className="space-y-2.5">
            {sessions.map((m) => (
              <div key={m.id} className="p-3.5 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] text-[12.5px] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[#122620]">{m.student_name} — {m.agenda}</p>
                  <span className="uppercase text-[11px] font-semibold text-[#0F6B5B]">{m.status}</span>
                </div>
                <p className="text-[#5C6E68]">{m.scheduled_at ? new Date(m.scheduled_at).toLocaleString() : ""}</p>
                {m.summary && <p className="text-[#3E524C]"><strong>Summary:</strong> {m.summary}</p>}
                {m.private_notes && <p className="text-[11.5px] text-[#8A4F07]">Private note: {m.private_notes}</p>}
                {m.status === "scheduled" && (
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={async () => {
                        await facultyApi.updateMentorshipSession(m.id, { status: "completed", summary: "Session completed." });
                        await load();
                        setBanner({ type: "success", text: "Session marked completed." });
                      }}
                      className="px-3 py-1 rounded bg-[#0F6B5B] text-white text-[11.5px] font-medium"
                    >
                      Mark Completed
                    </button>
                    <button
                      onClick={async () => {
                        await facultyApi.updateMentorshipSession(m.id, { status: "cancelled" });
                        await load();
                        setBanner({ type: "success", text: "Session cancelled." });
                      }}
                      className="px-3 py-1 rounded border border-[#EBC2C2] bg-white text-[#962626] text-[11.5px]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* ── 11. STUDENT GOAL MONITORING ──────────────────────────────────────────── */
function GoalsView() {
  const [goals, setGoals] = useState<FacultyGoalItem[]>([]);
  const [comment, setComment] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const load = useCallback(async () => { setGoals(await facultyApi.getGoals()); }, []);
  useEffect(() => { load(); }, [load]);

  const review = async (id: string, status_after: string, verified: boolean) => {
    const txt = (comment[id] || "").trim();
    if (!txt) return;
    await facultyApi.addGoalFeedback(id, { comment: txt, status_after, verified });
    setComment((p) => ({ ...p, [id]: "" }));
    await load();
    setBanner({ type: "success", text: "Goal feedback recorded and student notified." });
  };

  return (
    <Card title="Student Goal Monitoring" subtitle="Review goals, verify evidence, and provide actionable guidance">
      <Banner banner={banner} onClose={() => setBanner(null)} />
      {goals.length === 0 ? <Empty title="No student goals yet" desc="Goals created by assigned students will appear here." /> : (
        <div className="space-y-3">
          {goals.map((g) => (
            <div key={g.id} className="p-4 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] space-y-2 text-[12.5px]">
              <div className="flex justify-between gap-2">
                <p className="font-semibold text-[#122620]">{g.student_name}: {g.title}</p>
                <span className="uppercase text-[11px] font-semibold text-[#0F6B5B]">{g.status.replace("_", " ")} · {g.progress_pct}%</span>
              </div>
              {g.evidence_text && <p className="text-[#3E524C]"><strong>Evidence:</strong> {g.evidence_text}</p>}
              <input placeholder="Add faculty feedback…" value={comment[g.id] || ""} onChange={(e) => setComment((p) => ({ ...p, [g.id]: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" />
              <div className="flex flex-wrap gap-2">
                <button onClick={() => review(g.id, "completed", true)} className="px-3 py-1 rounded bg-[#0F6B5B] text-white text-[12px]">Verify & Complete</button>
                <button onClick={() => review(g.id, "needs_revision", false)} className="px-3 py-1 rounded border border-[#EBC2C2] bg-white text-[#962626] text-[12px]">Needs Revision</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ── 12. AI FACULTY ASSISTANT ─────────────────────────────────────────────── */
function AssistantView() {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<{ q: string; a: string; blocked: boolean; evidence: { record_id: string; detail: string }[] }[]>([]);

  const starterPrompts = [
    "Which assigned students have low attendance?",
    "Show active early warnings",
    "Which students have incomplete goals?",
    "Summarize placement preparation snapshot",
    "Summarize cohort academic performance",
  ];

  const runAsk = async (q: string) => {
    if (!q.trim()) return;
    setLoading(true);
    try {
      const res = await facultyApi.askAssistant(q.trim());
      setMessages((p) => [{ q: q.trim(), a: res.answer, blocked: res.blocked, evidence: res.evidence }, ...p]);
      setQuestion("");
    } finally {
      setLoading(false);
    }
  };

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAsk(question);
  };

  return (
    <Card title="AI Faculty Assistant" subtitle="PS3 firewall-protected, scoped strictly to your assigned students (never exposes private mentorship notes)">
      <div className="flex flex-wrap gap-1.5 mb-3">
        {starterPrompts.map((p) => (
          <button key={p} type="button" onClick={() => runAsk(p)} className="px-2.5 py-1 rounded-md border border-[#DDD6C8] bg-[#FAF8F4] hover:border-[#0F6B5B] text-[11.5px] text-[#3E524C]">
            {p}
          </button>
        ))}
      </div>
      <form onSubmit={ask} className="flex gap-2 mb-4">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about attendance, warnings, goals, or cohort summary…"
          className="flex-1 px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]"
        />
        <button type="submit" disabled={loading} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-medium disabled:opacity-60">
          <Send className="w-3.5 h-3.5" /> Ask
        </button>
      </form>
      {messages.length === 0 ? (
        <Empty title="Ask about your assigned cohort" desc="Click a prompt above or type a question to query real assigned-student records." />
      ) : (
        <div className="space-y-3">
          {messages.map((m, i) => (
            <div key={i} className={`p-4 rounded-lg border text-[13px] ${m.blocked ? "border-[#EBC2C2] bg-[#FBEAEA]" : "border-[#E5DFD3] bg-[#FAF8F4]"}`}>
              <p className="font-semibold text-[#122620]">{m.q}</p>
              <p className={`mt-1 ${m.blocked ? "text-[#962626]" : "text-[#3E524C]"}`}>{m.a}</p>
              {m.evidence.length > 0 && (
                <ul className="mt-2 pt-2 border-t border-[#E5DFD3] space-y-1 text-[12px] text-[#5C6E68]">
                  {m.evidence.map((ev) => <li key={ev.record_id}><strong>{ev.record_id}:</strong> {ev.detail}</li>)}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
