import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  Compass,
  Download,
  FileText,
  LayoutDashboard,
  MessageSquare,
  Mic,
  RefreshCw,
  Target,
  UserCheck,
  Users,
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
import { FacultyAttendance } from "./FacultyAttendance";
import { ProfileSettingsModal } from "./ProfileSettingsModal";
import { QAPortal } from "./QAPortal";
import { SkillCompetencyGraph } from "./SkillCompetencyGraph";
import { FacultyLeetCodeIntelligence } from "./FacultyLeetCodeIntelligence";
import { Card, EmptyState, StatusBanner, WorkspaceSubNav, formatApiError, type SubTabOption } from "./ui/PortalPrimitives";
import { PortalShell, type PortalNavGroup } from "./ui/PortalShell";
import { useToast } from "./ui/ToastProvider";
import { useUrlTab } from "../hooks/useUrlTab";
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
  | "campus_assistant";

const SIDEBAR_GROUPS: PortalNavGroup<FacultyTab>[] = [
  {
    heading: "OVERVIEW",
    items: [
      { id: "dashboard", label: "Faculty Dashboard", icon: LayoutDashboard },
    ],
  },
  {
    heading: "STUDENTS & ADVISING",
    items: [
      { id: "student360", label: "Student Advising", icon: UserCheck },
    ],
  },
  {
    heading: "ACADEMICS",
    items: [
      { id: "academics", label: "Academics & Guidance", icon: BarChart3 },
    ],
  },
  {
    heading: "CAREER & REVIEWS",
    items: [
      { id: "placement", label: "Career & Reviews", icon: Briefcase },
    ],
  },
  {
    heading: "AI WORKSPACE",
    items: [
      { id: "campus_assistant", label: "AI Campus Assistant", icon: MessageSquare },
    ],
  },
];

const ADVISING_SUBTABS: SubTabOption<FacultyTab>[] = [
  { id: "student360", label: "Student 360° Profile", icon: UserCheck },
  { id: "warnings", label: "Early Warning System", icon: AlertTriangle },
  { id: "mentorship", label: "Smart Mentorship", icon: Users },
  { id: "goals", label: "Goal Monitoring", icon: Target },
];

const ACADEMICS_SUBTABS: SubTabOption<FacultyTab>[] = [
  { id: "academics", label: "Class & Academic Analytics", icon: BarChart3 },
  { id: "learning", label: "Learning Progress & Guidance", icon: Compass },
];

const CAREER_SUBTABS: SubTabOption<FacultyTab>[] = [
  { id: "placement", label: "Placement Monitoring", icon: Briefcase },
  { id: "resumes", label: "Resume Review & Feedback", icon: FileText },
  { id: "interviews", label: "Mock Interview Evaluation", icon: Mic },
];

const errText = formatApiError;

function Empty({ title, desc, action }: { title: string; desc: string; action?: React.ReactNode }) {
  return <EmptyState title={title} description={desc} action={action} />;
}

const Banner = StatusBanner;

const FACULTY_TABS: readonly FacultyTab[] = [
  "dashboard",
  "notifications",
  "student360",
  "warnings",
  "academics",
  "learning",
  "placement",
  "resumes",
  "interviews",
  "mentorship",
  "goals",
  "campus_assistant",
];

export function FacultyPortal() {
  const { operator, logout } = useAuth();
  const [activeTab, setActiveTab] = useUrlTab<FacultyTab>("/faculty", FACULTY_TABS, "dashboard");
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const navigate = (tab: FacultyTab, studentId?: string) => {
    if (studentId) setSelectedStudentId(studentId);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  };

  const isAdvisingWorkspace = activeTab === "student360" || activeTab === "warnings" || activeTab === "mentorship" || activeTab === "goals";
  const isAcademicsWorkspace = activeTab === "academics" || activeTab === "learning";
  const isCareerWorkspace = activeTab === "placement" || activeTab === "resumes" || activeTab === "interviews";

  const isItemActive = (id: FacultyTab) => {
    if (id === "student360") return isAdvisingWorkspace;
    if (id === "academics") return isAcademicsWorkspace;
    if (id === "placement") return isCareerWorkspace;
    return activeTab === id;
  };

  const pageTitleMap: Record<FacultyTab, string> = {
    dashboard: "Faculty Dashboard",
    notifications: "Notifications",
    student360: "Student Advising",
    warnings: "Student Advising",
    mentorship: "Student Advising",
    goals: "Student Advising",
    academics: "Academics & Guidance",
    learning: "Academics & Guidance",
    placement: "Career & Reviews",
    resumes: "Career & Reviews",
    interviews: "Career & Reviews",
    campus_assistant: "AI Campus Assistant",
  };

  return (
    <>
      <PortalShell
        portalLabel="Faculty Portal"
        pageTitle={pageTitleMap[activeTab]}
        groups={SIDEBAR_GROUPS}
        isItemActive={isItemActive}
        onSelectItem={(id) => navigate(id)}
        onLogoClick={() => navigate("dashboard")}
        onOpenNotifications={() => navigate("notifications")}
        onOpenSettings={() => setSettingsOpen(true)}
        onQuickAskAI={() => navigate("campus_assistant")}
        showQuickAskAI={activeTab !== "campus_assistant"}
        userName={operator?.full_name || operator?.username}
        onLogout={logout}
      >
        {isAdvisingWorkspace && (
          <WorkspaceSubNav tabs={ADVISING_SUBTABS} activeTab={activeTab} onSelect={(id) => navigate(id)} />
        )}
        {isAcademicsWorkspace && (
          <WorkspaceSubNav tabs={ACADEMICS_SUBTABS} activeTab={activeTab} onSelect={(id) => navigate(id)} />
        )}
        {isCareerWorkspace && (
          <WorkspaceSubNav tabs={CAREER_SUBTABS} activeTab={activeTab} onSelect={(id) => navigate(id)} />
        )}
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
        {activeTab === "campus_assistant" && (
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
      </PortalShell>

      <ProfileSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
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
  const { showToast } = useToast();
  const [items, setItems] = useState<FacultyNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [category, setCategory] = useState("academic");
  const [sendEmail, setSendEmail] = useState(true);
  const [sending, setSending] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    facultyApi.getNotifications().then(setItems).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3 || message.trim().length < 5) return;
    setSending(true);
    try {
      const res = await facultyApi.sendAnnouncement({
        title: title.trim(),
        message: message.trim(),
        category,
        send_email: sendEmail,
      });
      showToast(
        `Sent to ${res.notified_students} student(s)` + (res.emailed_recipients > 0 ? ` · ${res.emailed_recipients} email(s) dispatched` : ""),
        "success"
      );
      setTitle("");
      setMessage("");
    } catch (err) {
      showToast(errText(err, "Failed to send announcement"), "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card
        title="Send Announcement to Assigned Students"
        subtitle="Notifies your assigned students in their portal and by email"
      >
        <form onSubmit={handleSendAnnouncement} className="space-y-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Announcement title (e.g., Lab Assessment Friday)"
              className="sm:col-span-2 px-3.5 py-2 rounded-lg border border-[#DDD6C8] text-[13px] focus:outline-none focus:border-[#0F6B5B]"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
            >
              <option value="announcement">Announcement</option>
              <option value="academic">Academic</option>
              <option value="placement">Placement</option>
              <option value="deadline">Deadline</option>
            </select>
          </div>
          <textarea
            required
            minLength={5}
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write your message for assigned students…"
            className="w-full px-3.5 py-2 rounded-lg border border-[#DDD6C8] text-[13px] focus:outline-none focus:border-[#0F6B5B]"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-[12.5px] text-[#3E524C] cursor-pointer">
              <input
                type="checkbox"
                checked={sendEmail}
                onChange={(e) => setSendEmail(e.target.checked)}
                className="rounded border-[#DDD6C8]"
              />
              <span>Also send automatic email notification</span>
            </label>
            <button
              type="submit"
              disabled={sending}
              className="px-4 py-2 rounded-lg bg-[#122620] text-[#F4F1EA] text-[13px] font-semibold hover:bg-[#0F6B5B] disabled:opacity-60"
            >
              {sending ? "Sending…" : "Send Announcement"}
            </button>
          </div>
        </form>
      </Card>

      <Card title="Faculty Notifications" subtitle="Campus notices and items needing your attention">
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
    </div>
  );
}

/* ── 3. STUDENT 360° PROFILE + ROSTER ASSIGNMENT + LEETCODE INTELLIGENCE ───── */
function Student360View({ initialStudentId }: { initialStudentId: string }) {
  const [roster, setRoster] = useState<FacultyRosterStudent[]>([]);
  const [selectedId, setSelectedId] = useState(initialStudentId);
  const [profile, setProfile] = useState<Student360Data | null>(null);
  const [courseName, setCourseName] = useState("");
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [lcFilter, setLcFilter] = useState<"all" | "connected" | "not_linked">("all");
  const [detailMode, setDetailMode] = useState<"profile" | "leetcode">("profile");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadRoster = useCallback(async () => {
    const r = await facultyApi.getRoster();
    setRoster(r);
  }, []);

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

  const departments = Array.from(new Set(roster.map((r) => r.department).filter(Boolean))) as string[];
  const q = search.trim().toLowerCase();
  const filteredRoster = roster.filter((st) => {
    if (q) {
      const hit =
        st.full_name.toLowerCase().includes(q) ||
        st.username.toLowerCase().includes(q) ||
        (st.roll_number || "").toLowerCase().includes(q);
      if (!hit) return false;
    }
    if (deptFilter !== "all" && st.department !== deptFilter) return false;
    if (lcFilter === "connected" && !st.leetcode_connected) return false;
    if (lcFilter === "not_linked" && st.leetcode_connected) return false;
    return true;
  });

  const assigned = roster.filter((r) => r.is_assigned);

  // Dedicated LeetCode Coding Intelligence view for the selected student
  if (selectedId && detailMode === "leetcode") {
    return (
      <FacultyLeetCodeIntelligence
        studentId={selectedId}
        onBack={() => setDetailMode("profile")}
      />
    );
  }

  return (
    <div className="space-y-5">
      <StatusBannerOrNull banner={banner} onClose={() => setBanner(null)} />
      <Card
        title="Student Roster & Selection"
        subtitle="Search or filter students by name, register number, department, or LeetCode status. Faculty can only open profiles of assigned students."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 mb-3">
          <input
            placeholder="Search name or register no…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12.5px] bg-white"
          />
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12.5px] bg-white"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <select
            value={lcFilter}
            onChange={(e) => setLcFilter(e.target.value as "all" | "connected" | "not_linked")}
            className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12.5px] bg-white"
          >
            <option value="all">All LeetCode Status</option>
            <option value="connected">LeetCode Connected</option>
            <option value="not_linked">Not Linked</option>
          </select>
          <input
            placeholder="Course label when assigning"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12.5px] bg-white"
          />
        </div>
        {filteredRoster.length === 0 ? (
          <Empty title="No matching students" desc="Try clearing the search or filter criteria." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {filteredRoster.map((st) => {
              const isSelected = selectedId === st.id;
              return (
                <div
                  key={st.id}
                  className={`p-3 rounded-xl border flex flex-col gap-2 text-[12.5px] transition-colors ${
                    isSelected ? "border-[#0F6B5B] bg-[#E3F2EE]/40" : "border-[#E5DFD3] bg-[#FAF8F4]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      onClick={() => {
                        if (st.is_assigned) {
                          setSelectedId(st.id);
                          setDetailMode("profile");
                        }
                      }}
                      className="text-left min-w-0 flex-1"
                    >
                      <p className="font-semibold text-[#122620] truncate">{st.full_name}</p>
                      <p className="text-[11px] text-[#5C6E68] truncate">
                        {st.roll_number || st.username} · {st.department || "Dept N/A"}
                        {st.year ? ` · Yr ${st.year}` : ""}
                      </p>
                    </button>
                    <button
                      onClick={() => toggleAssign(st)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex-shrink-0 ${
                        st.is_assigned
                          ? "border border-[#DDD6C8] bg-white text-[#962626]"
                          : "bg-[#0F6B5B] text-white"
                      }`}
                    >
                      {st.is_assigned ? "Unassign" : "Assign"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#EFEAE0] text-[11px]">
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold border ${
                        st.leetcode_connected
                          ? "bg-[#E3F4ED] text-[#0B5D40] border-[#B7DEC9]"
                          : "bg-white text-[#6B7B75] border-[#DDD6C8]"
                      }`}
                    >
                      {st.leetcode_connected ? `LC: @${st.leetcode_username}` : "LC Not Linked"}
                    </span>
                    {st.is_assigned && (
                      <button
                        onClick={() => {
                          setSelectedId(st.id);
                          setDetailMode("leetcode");
                        }}
                        className="font-semibold text-[#0F6B5B] hover:underline"
                      >
                        LeetCode Intel →
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {assigned.length > 0 && profile && (
        <div className="space-y-5">
          <Card
            title={`Student 360° — ${profile.basic.full_name}`}
            subtitle={`${profile.basic.department || "Department N/A"} · Roll: ${profile.basic.roll_number || "N/A"} · Goal: ${profile.basic.career_goal || "Not set"}`}
            action={
              <button
                onClick={() => setDetailMode("leetcode")}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12px] font-medium hover:bg-[#0B5D40] transition-colors"
              >
                Open LeetCode Coding Intelligence →
              </button>
            }
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-[12.5px]">
              <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]"><p className="text-[#5C6E68]">CGPA</p><p className="text-[18px] font-semibold">{profile.academics.cgpa ?? "N/A"}</p></div>
              <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]"><p className="text-[#5C6E68]">Attendance</p><p className="text-[18px] font-semibold">{profile.academics.attendance_pct !== null ? `${profile.academics.attendance_pct}%` : "N/A"}</p></div>
              <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]"><p className="text-[#5C6E68]">Resumes</p><p className="text-[18px] font-semibold">{profile.resumes.length}</p></div>
              <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]"><p className="text-[#5C6E68]">Warnings</p><p className="text-[18px] font-semibold">{profile.warnings.filter((w) => w.status === "active").length}</p></div>
            </div>
            <div className="text-[12.5px]">
              <p className="font-semibold text-[#122620] mb-1.5">Active Goals ({profile.goals.length})</p>
              {profile.goals.length ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {profile.goals.map((g) => (
                    <p key={g.id} className="text-[#3E524C] px-3 py-2 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3]">• {g.title} — {g.status} ({g.progress_pct}%)</p>
                  ))}
                </div>
              ) : (
                <span className="text-[#6B7B75]">No goals created yet.</span>
              )}
            </div>
          </Card>

          <SkillCompetencyGraph
            skills={profile.skills}
            resumeSkills={Array.from(new Set(profile.resumes.flatMap((r) => r.extracted_skills || [])))}
            careerGoal={profile.basic.career_goal}
            studentName={profile.basic.full_name}
            title={`Skill Intelligence & Competency Graph — ${profile.basic.full_name}`}
            subtitle={`Connected skill map combining ${profile.skills.length} listed skill(s), ${profile.resumes.flatMap((r) => r.extracted_skills || []).length} resume detection(s), and ${profile.basic.career_goal || "placement"} readiness gaps.`}
          />
        </div>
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
  const { showToast } = useToast();
  const [exportingCsv, setExportingCsv] = useState(false);

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const blob = await facultyApi.exportCohortCsv();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "faculty_cohort.csv";
      a.click();
      URL.revokeObjectURL(url);
      showToast("Cohort CSV exported", "success");
    } catch (err) {
      showToast(errText(err, "Failed to export cohort CSV"), "error");
    } finally {
      setExportingCsv(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card
        title="Placement Monitoring"
        subtitle="Student eligibility criteria, GPA, attendance, and interview readiness"
        action={
          data && data.students.length > 0 ? (
            <button
              onClick={handleExportCsv}
              disabled={exportingCsv}
              className="btn-ghost py-1.5 px-3 text-[12px]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingCsv ? "Exporting…" : "Export Cohort CSV"}</span>
            </button>
          ) : undefined
        }
      >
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

/* ── 7. RESUME REVIEW & UPCOMING PLACEMENT CHECK ─────────────────────────── */
function ResumesView() {
  const [items, setItems] = useState<FacultyResumeItem[]>([]);
  const [comment, setComment] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<"all" | "placement_ready" | "pending_review" | "approved" | "revision_requested">("all");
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

  const placementSavedCount = items.filter((r) => r.is_placement_ready).length;
  const filtered = items.filter((r) => {
    if (filter === "placement_ready") return !!r.is_placement_ready;
    if (filter === "pending_review") return r.review_status === "pending_review";
    if (filter === "approved") return r.review_status === "approved";
    if (filter === "revision_requested") return r.review_status === "revision_requested";
    return true;
  });

  return (
    <Card
      title="Resume Review & Placement Readiness Check"
      subtitle="Inspect student-saved placement resumes, view ATS scores, download PDFs, and leave faculty verification feedback"
      action={
        <div className="flex flex-wrap gap-1 bg-[#FAF8F4] p-0.5 rounded-lg border border-[#DDD6C8] text-[11px]">
          {[
            { id: "all", label: `All (${items.length})` },
            { id: "placement_ready", label: `Saved for Placement (${placementSavedCount})` },
            { id: "pending_review", label: "Pending" },
            { id: "approved", label: "Approved" },
            { id: "revision_requested", label: "Needs Revision" },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id as typeof filter)}
              className={`px-2.5 py-1 rounded-md font-medium ${filter === f.id ? "bg-white text-[#0F6B5B] shadow-sm" : "text-[#5C6E68]"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      }
    >
      <Banner banner={banner} onClose={() => setBanner(null)} />
      {filtered.length === 0 ? <Empty title="No matching resumes" desc="Resumes uploaded or saved for placement by assigned students will appear here." /> : (
        <div className="space-y-4">
          {filtered.map((r) => {
            const ats = r.ats_score ?? r.ai_analysis?.score;
            const grade = r.ats_grade ?? r.ai_analysis?.grade;
            return (
              <div
                key={r.id}
                className={`p-4 rounded-xl border space-y-2.5 text-[12.5px] ${
                  r.is_placement_ready ? "border-[#0F6B5B] bg-[#E3F2EE]/30" : "border-[#E5DFD3] bg-[#FAF8F4]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-[13.5px] text-[#122620]">{r.student_name} — {r.original_filename}</p>
                    {r.is_placement_ready && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#E3F4ED] text-[#0B5D40] border border-[#B7DEC9] text-[10.5px] font-semibold">
                        ✓ Saved for Placement{r.placement_target ? ` · ${r.placement_target}` : ""}
                      </span>
                    )}
                    {typeof ats === "number" && (
                      <span className="px-2 py-0.5 rounded-full bg-white border border-[#DDD6C8] text-[#122620] text-[10.5px] font-semibold">
                        ATS {ats}/100{grade ? ` (${grade})` : ""}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => facultyApi.downloadResumePdf(r.id, r.original_filename)}
                      className="px-2.5 py-1 rounded-md border border-[#DDD6C8] bg-white hover:border-[#0F6B5B] text-[11.5px] font-medium text-[#0F6B5B]"
                    >
                      Download PDF
                    </button>
                    <span className="px-2 py-0.5 rounded bg-[#E3F2EE] text-[#0F6B5B] text-[11px] font-semibold uppercase">
                      {r.review_status.replace("_", " ")}
                    </span>
                  </div>
                </div>
                <p className="text-[#5C6E68]">
                  AI-extracted skills: {r.extracted_skills.join(", ") || "None"} · Missing sections: {r.missing_sections.join(", ") || "None"}
                </p>
                {r.reviews.length > 0 && (
                  <div className="bg-white rounded-lg border border-[#E5DFD3] p-2.5 space-y-1">
                    {r.reviews.slice(0, 2).map((rv) => (
                      <p key={rv.id} className="text-[11.5px] text-[#3E524C]">
                        <strong className="uppercase text-[#0F6B5B]">{rv.status.replace("_", " ")}:</strong> {rv.comments}
                      </p>
                    ))}
                  </div>
                )}
                <textarea rows={2} placeholder="Write faculty feedback for upcoming placement…" value={comment[r.id] || ""} onChange={(e) => setComment((p) => ({ ...p, [r.id]: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white" />
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => submit(r.id, "feedback_provided")} className="px-3 py-1.5 rounded bg-[#0F6B5B] text-white text-[12px]">Send Feedback</button>
                  <button onClick={() => submit(r.id, "revision_requested")} className="px-3 py-1.5 rounded border border-[#EBC2C2] bg-white text-[#962626] text-[12px]">Request Revision</button>
                  <button onClick={() => submit(r.id, "approved")} className="px-3 py-1.5 rounded bg-[#122620] text-[#F4F1EA] text-[12px]">Approve for Placement</button>
                </div>
              </div>
            );
          })}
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
  const [resTitle, setResTitle] = useState<Record<string, string>>({});
  const [resUrl, setResUrl] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const load = useCallback(async () => { setRows(await facultyApi.getLearning()); }, []);
  useEffect(() => { load(); }, [load]);

  const send = async (r: FacultyLearningRow) => {
    const txt = (note[r.student_id] || "").trim();
    if (!txt) return;
    await facultyApi.addGuidance({
      student_id: r.student_id,
      roadmap_id: r.roadmap_id,
      recommendation: txt,
      resource_title: (resTitle[r.student_id] || "").trim() || undefined,
      resource_url: (resUrl[r.student_id] || "").trim() || undefined,
    });
    setNote((p) => ({ ...p, [r.student_id]: "" }));
    setResTitle((p) => ({ ...p, [r.student_id]: "" }));
    setResUrl((p) => ({ ...p, [r.student_id]: "" }));
    await load();
    setBanner({ type: "success", text: "Learning guidance sent and displayed inside the student's Learning Roadmap." });
  };

  return (
    <Card title="Learning Progress & Guidance" subtitle="Monitor roadmaps, inspect topic completion, and share approved guidance notes with resources">
      <Banner banner={banner} onClose={() => setBanner(null)} />
      {rows.length === 0 ? <Empty title="No assigned students" desc="Assign students to monitor their learning roadmaps." /> : (
        <div className="space-y-4">
          {rows.map((r) => {
            const pct = r.progress_pct ?? 0;
            const isOpen = !!expanded[r.student_id];
            const items = r.items || [];
            return (
              <div key={r.student_id} className="p-4 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] space-y-3 text-[12.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[14px] text-[#122620]">
                      {r.student_name} — <span className="text-[#0F6B5B]">{r.career_goal || "No roadmap yet"}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#122620]">
                      {r.progress_pct !== null ? `${r.progress_pct}% (${r.completed_count}/${r.total_count})` : "Not started"}
                    </span>
                    {items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpanded((p) => ({ ...p, [r.student_id]: !p[r.student_id] }))}
                        className="px-2.5 py-1 rounded-md border border-[#DDD6C8] bg-white text-[11.5px] font-medium text-[#0F6B5B] hover:border-[#0F6B5B]"
                      >
                        {isOpen ? "Hide Topics" : `View Topics (${items.length})`}
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                {r.progress_pct !== null && (
                  <div className="h-2 rounded-full bg-[#E5DFD3] overflow-hidden">
                    <div className="h-full rounded-full bg-[#0F6B5B] transition-all" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
                  </div>
                )}

                {/* Expandable Roadmap Topics Breakdown */}
                {isOpen && items.length > 0 && (
                  <div className="bg-white rounded-lg border border-[#E5DFD3] p-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {items.map((it) => (
                      <div key={it.id} className="flex items-center justify-between gap-2 text-[12px] py-1 px-2 rounded bg-[#FAF8F4]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] border flex-shrink-0 ${
                            it.status === "completed"
                              ? "bg-[#E3F4ED] border-[#1C8A43] text-[#1C8A43]"
                              : it.status === "in_progress"
                              ? "bg-[#FDF2DF] border-[#B4690E] text-[#8A4F07]"
                              : "bg-white border-[#C9C2B3] text-[#9AA6A2]"
                          }`}>
                            {it.status === "completed" ? "✓" : it.status === "in_progress" ? "◐" : "○"}
                          </span>
                          <span className={`truncate ${it.status === "completed" ? "line-through text-[#6B7B75]" : "text-[#122620]"}`}>
                            W{it.target_week}: {it.topic}
                          </span>
                        </div>
                        <span className="text-[10.5px] capitalize text-[#5C6E68] flex-shrink-0">{it.status.replace("_", " ")}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Send Guidance Form with Optional Resource */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    placeholder="Add recommendation or topic guidance…"
                    value={note[r.student_id] || ""}
                    onChange={(e) => setNote((p) => ({ ...p, [r.student_id]: e.target.value }))}
                    className="sm:col-span-3 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white"
                  />
                  <input
                    placeholder="Optional resource title (e.g., NeetCode Graphs)"
                    value={resTitle[r.student_id] || ""}
                    onChange={(e) => setResTitle((p) => ({ ...p, [r.student_id]: e.target.value }))}
                    className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white text-[12px]"
                  />
                  <input
                    placeholder="Optional resource URL (https://…)"
                    value={resUrl[r.student_id] || ""}
                    onChange={(e) => setResUrl((p) => ({ ...p, [r.student_id]: e.target.value }))}
                    className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white text-[12px]"
                  />
                  <button
                    onClick={() => send(r)}
                    className="px-3 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12px] font-medium hover:bg-[#0B5D40]"
                  >
                    Send Guidance
                  </button>
                </div>

                {/* Sent Guidance History */}
                {r.guidance && r.guidance.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6E68]">
                      Sent Guidance History ({r.guidance.length})
                    </p>
                    {r.guidance.map((g) => (
                      <div key={g.id} className="px-3 py-2 rounded-lg bg-white border border-[#E5DFD3] flex flex-wrap items-start justify-between gap-2 text-[12px]">
                        <div className="space-y-0.5">
                          <p className="text-[#122620]">{g.recommendation}</p>
                          {(g.resource_title || g.resource_url) && (
                            g.resource_url ? (
                              <a href={g.resource_url} target="_blank" rel="noreferrer" className="text-[11.5px] font-medium text-[#0F6B5B] hover:underline">
                                ↗ {g.resource_title || g.resource_url}
                              </a>
                            ) : (
                              <span className="text-[11.5px] text-[#5C6E68]">Resource: {g.resource_title}</span>
                            )
                          )}
                        </div>
                        <span className="text-[10.5px] text-[#6B7B75] flex-shrink-0">
                          {g.created_at ? new Date(g.created_at).toLocaleDateString() : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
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
  const [followUpAt, setFollowUpAt] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "scheduled" | "completed" | "cancelled">("all");
  const [actionDraft, setActionDraft] = useState<Record<string, string>>({});
  const [actionDue, setActionDue] = useState<Record<string, string>>({});
  const [actionShared, setActionShared] = useState<Record<string, boolean>>({});
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [summaryDraft, setSummaryDraft] = useState("");
  const [nextFollowDraft, setNextFollowDraft] = useState("");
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
      next_follow_up_at: followUpAt ? new Date(followUpAt).toISOString() : undefined,
    });
    setAgenda("");
    setPrivateNotes("");
    setFollowUpAt("");
    await load();
    setBanner({ type: "success", text: "Mentorship meeting scheduled & student notified. Private notes stay confidential." });
  };

  const addAction = async (sessionId: string) => {
    const txt = (actionDraft[sessionId] || "").trim();
    if (!txt) return;
    const shared = actionShared[sessionId] ?? true;
    await facultyApi.addMentorshipAction(sessionId, {
      action_item: txt,
      due_date: actionDue[sessionId] ? new Date(actionDue[sessionId]).toISOString() : undefined,
      shared_with_student: shared,
    });
    setActionDraft((p) => ({ ...p, [sessionId]: "" }));
    setActionDue((p) => ({ ...p, [sessionId]: "" }));
    await load();
    setBanner({
      type: "success",
      text: shared ? "Action item added and shared live with the student." : "Private faculty action item saved.",
    });
  };

  const completeSession = async (sessionId: string) => {
    await facultyApi.updateMentorshipSession(sessionId, {
      status: "completed",
      summary: summaryDraft.trim() || "Session completed.",
      next_follow_up_at: nextFollowDraft ? new Date(nextFollowDraft).toISOString() : undefined,
    });
    setCompletingId(null);
    setSummaryDraft("");
    setNextFollowDraft("");
    await load();
    setBanner({ type: "success", text: "Session completed with summary shared to student." });
  };

  const scheduledCount = sessions.filter((m) => m.status === "scheduled").length;
  const completedCount = sessions.filter((m) => m.status === "completed").length;
  const allActions = sessions.flatMap((m) => m.actions || []);
  const openActions = allActions.filter((a) => a.status !== "completed").length;
  const doneActions = allActions.filter((a) => a.status === "completed").length;
  const filtered = statusFilter === "all" ? sessions : sessions.filter((m) => m.status === statusFilter);

  const actionStatusStyle = (st: string) =>
    st === "completed"
      ? "bg-[#E3F4ED] text-[#0B5D40] border-[#B7DEC9]"
      : st === "in_progress"
      ? "bg-[#FDF2DF] text-[#8A4F07] border-[#EBD0A2]"
      : "bg-white text-[#5C6E68] border-[#DDD6C8]";

  return (
    <div className="space-y-5">
      <Banner banner={banner} onClose={() => setBanner(null)} />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Scheduled", value: scheduledCount, tone: "text-[#0F6B5B]" },
          { label: "Completed", value: completedCount, tone: "text-[#1C8A43]" },
          { label: "Open Action Items", value: openActions, tone: "text-[#B4690E]" },
          { label: "Student Done", value: doneActions, tone: "text-[#122620]" },
        ].map((k) => (
          <div key={k.label} className="p-3.5 rounded-xl bg-white border border-[#DDD6C8]">
            <p className="text-[11.5px] text-[#5C6E68]">{k.label}</p>
            <p className={`text-[22px] font-bold mt-0.5 ${k.tone}`}>{k.value}</p>
          </div>
        ))}
      </div>

      <Card title="Schedule Mentorship Session" subtitle="Students see the agenda, follow-up date, summary, and shared action items live. Private notes stay confidential.">
        {roster.length === 0 ? <Empty title="No assigned mentees" desc="Assign students in Student 360° Profile before scheduling sessions." /> : (
          <form onSubmit={schedule} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
            <label className="space-y-1">
              <span className="text-[11.5px] font-medium text-[#5C6E68]">Assigned Student</span>
              <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white">{roster.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
            </label>
            <label className="space-y-1">
              <span className="text-[11.5px] font-medium text-[#5C6E68]">Session Date &amp; Time</span>
              <input required type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white" />
            </label>
            <input required placeholder="Meeting agenda (e.g., Placement readiness & resume check-in)" value={agenda} onChange={(e) => setAgenda(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white sm:col-span-2" />
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11.5px] font-medium text-[#5C6E68]">Optional Next Follow-Up Date</span>
              <input type="datetime-local" value={followUpAt} onChange={(e) => setFollowUpAt(e.target.value)} className="w-full sm:w-auto px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white" />
            </label>
            <textarea rows={2} placeholder="Private faculty notes (strictly hidden from student portal)" value={privateNotes} onChange={(e) => setPrivateNotes(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white sm:col-span-2" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#0F6B5B] text-white font-medium w-fit hover:bg-[#0B5D40] transition-colors">Schedule Session &amp; Notify Student</button>
          </form>
        )}
      </Card>

      <Card
        title={`Mentorship Sessions (${filtered.length})`}
        subtitle="Track summaries and student-synced action items across all sessions"
        action={
          <div className="flex items-center gap-1 bg-[#FAF8F4] p-0.5 rounded-lg border border-[#DDD6C8] text-[11.5px]">
            {(["all", "scheduled", "completed", "cancelled"] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-md capitalize font-medium ${statusFilter === st ? "bg-white text-[#0F6B5B] shadow-sm" : "text-[#5C6E68]"}`}
              >
                {st}
              </button>
            ))}
          </div>
        }
      >
        {filtered.length === 0 ? <Empty title="No sessions in this view" desc="Scheduled mentorship meetings will appear here." /> : (
          <div className="space-y-3.5">
            {filtered.map((m) => (
              <div key={m.id} className="p-4 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] text-[12.5px] space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[13.5px] text-[#122620]">{m.student_name} — {m.agenda}</p>
                    <p className="text-[12px] text-[#5C6E68] mt-0.5">
                      {m.scheduled_at ? new Date(m.scheduled_at).toLocaleString() : ""}
                      {m.next_follow_up_at && ` · Follow-up: ${new Date(m.next_follow_up_at).toLocaleDateString()}`}
                    </p>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full uppercase text-[10.5px] font-semibold border ${
                    m.status === "completed"
                      ? "bg-[#E3F4ED] text-[#0B5D40] border-[#B7DEC9]"
                      : m.status === "cancelled"
                      ? "bg-[#FBEAEA] text-[#962626] border-[#E8C5C5]"
                      : "bg-[#E3F2EE] text-[#0F6B5B] border-[#B7DEC9]"
                  }`}>
                    {m.status}
                  </span>
                </div>

                {m.summary && (
                  <p className="text-[#274038] bg-white px-3 py-2 rounded-lg border border-[#E5DFD3]">
                    <strong>Shared Summary:</strong> {m.summary}
                  </p>
                )}
                {m.private_notes && (
                  <p className="text-[11.5px] text-[#8A4F07] bg-[#FDF2DF] px-3 py-1.5 rounded-lg border border-[#EBD0A2]">
                    <strong>Confidential Note (hidden from student):</strong> {m.private_notes}
                  </p>
                )}

                {/* Action Items Manager */}
                <div className="bg-white rounded-lg border border-[#E5DFD3] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#5C6E68]">
                      Action Items ({m.actions.length})
                    </p>
                    <span className="text-[11px] text-[#6B7B75]">
                      {m.actions.filter((a) => a.status === "completed").length}/{m.actions.length} done
                    </span>
                  </div>
                  {m.actions.length > 0 && (
                    <div className="space-y-1.5">
                      {m.actions.map((a) => (
                        <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-[12px] py-1.5 border-b border-[#EFEAE0] last:border-b-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`font-medium ${a.status === "completed" ? "line-through text-[#6B7B75]" : "text-[#122620]"}`}>
                              {a.action_item}
                            </span>
                            {!a.shared_with_student && (
                              <span className="px-1.5 py-0.5 rounded bg-[#FDF2DF] text-[#8A4F07] text-[10px] font-semibold">Private</span>
                            )}
                            {a.due_date && (
                              <span className="text-[11px] text-[#6B7B75]">Due {new Date(a.due_date).toLocaleDateString()}</span>
                            )}
                          </div>
                          <select
                            value={a.status}
                            onChange={async (e) => {
                              await facultyApi.updateMentorshipAction(a.id, e.target.value as "pending" | "in_progress" | "completed");
                              await load();
                            }}
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${actionStatusStyle(a.status)}`}
                          >
                            <option value="pending">Pending</option>
                            <option value="in_progress">In Progress</option>
                            <option value="completed">Completed</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      placeholder="Add action item for this session…"
                      value={actionDraft[m.id] || ""}
                      onChange={(e) => setActionDraft((p) => ({ ...p, [m.id]: e.target.value }))}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] text-[12px]"
                    />
                    <input
                      type="date"
                      value={actionDue[m.id] || ""}
                      onChange={(e) => setActionDue((p) => ({ ...p, [m.id]: e.target.value }))}
                      className="px-2 py-1.5 rounded-lg border border-[#DDD6C8] text-[12px]"
                    />
                    <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#3E524C] whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={actionShared[m.id] ?? true}
                        onChange={(e) => setActionShared((p) => ({ ...p, [m.id]: e.target.checked }))}
                      />
                      Share
                    </label>
                    <button
                      type="button"
                      onClick={() => addAction(m.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#122620] text-[#F4F1EA] text-[12px] font-medium whitespace-nowrap"
                    >
                      + Add Item
                    </button>
                  </div>
                </div>

                {/* Session Actions */}
                {m.status === "scheduled" && (
                  completingId === m.id ? (
                    <div className="p-3 rounded-lg bg-white border border-[#B7DEC9] space-y-2">
                      <textarea
                        rows={2}
                        placeholder="Write shared session summary & key takeaways for the student…"
                        value={summaryDraft}
                        onChange={(e) => setSummaryDraft(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[12.5px]"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="datetime-local"
                          value={nextFollowDraft}
                          onChange={(e) => setNextFollowDraft(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] text-[12px]"
                        />
                        <button
                          onClick={() => completeSession(m.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12px] font-medium"
                        >
                          Save Summary &amp; Complete
                        </button>
                        <button
                          onClick={() => setCompletingId(null)}
                          className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[#5C6E68] text-[12px]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          setCompletingId(m.id);
                          setSummaryDraft(m.summary || "");
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12px] font-medium"
                      >
                        Complete with Summary
                      </button>
                      <button
                        onClick={async () => {
                          await facultyApi.updateMentorshipSession(m.id, { status: "cancelled" });
                          await load();
                          setBanner({ type: "success", text: "Session cancelled and student notified." });
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[#EBC2C2] bg-white text-[#962626] text-[12px]"
                      >
                        Cancel Session
                      </button>
                    </div>
                  )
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
  const [roster, setRoster] = useState<FacultyRosterStudent[]>([]);
  const [goals, setGoals] = useState<FacultyGoalItem[]>([]);
  const [comment, setComment] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [showAssign, setShowAssign] = useState(false);
  const [newStudentId, setNewStudentId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("skill");
  const [newTargetDate, setNewTargetDate] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newMilestones, setNewMilestones] = useState("");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    const [r, g] = await Promise.all([facultyApi.getRoster(), facultyApi.getGoals()]);
    const assigned = r.filter((x) => x.is_assigned);
    setRoster(assigned);
    setGoals(g);
    if (!newStudentId && assigned.length > 0) setNewStudentId(assigned[0].id);
  }, [newStudentId]);

  useEffect(() => { load(); }, [load]);

  const assignGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentId || !newTitle.trim()) return;
    const msList = newMilestones.split("\n").map((s) => s.trim()).filter(Boolean);
    await facultyApi.assignGoal({
      student_id: newStudentId,
      title: newTitle.trim(),
      description: newDesc.trim() || undefined,
      category: newCategory,
      target_date: newTargetDate ? new Date(newTargetDate).toISOString() : undefined,
      milestones: msList,
    });
    setNewTitle("");
    setNewDesc("");
    setNewTargetDate("");
    setNewMilestones("");
    setShowAssign(false);
    await load();
    setBanner({ type: "success", text: "Goal assigned with milestones & student notified." });
  };

  const review = async (id: string, status_after: string, verified: boolean) => {
    const txt = (comment[id] || "").trim() || (verified ? "Verified and approved." : "Please revise and resubmit evidence.");
    await facultyApi.addGoalFeedback(id, { comment: txt, status_after, verified });
    setComment((p) => ({ ...p, [id]: "" }));
    await load();
    setBanner({ type: "success", text: "Goal feedback recorded and student notified live." });
  };

  const awaitingCount = goals.filter((g) => g.status === "awaiting_review").length;
  const revisionCount = goals.filter((g) => g.status === "needs_revision").length;
  const completedCount = goals.filter((g) => g.status === "completed").length;
  const filtered = statusFilter === "all" ? goals : goals.filter((g) => g.status === statusFilter);

  const badgeTone = (status: string) => {
    if (status === "completed") return "bg-[#E3F4ED] text-[#0B5D40] border-[#B7DEC9]";
    if (status === "awaiting_review") return "bg-[#FDF2DF] text-[#8A4F07] border-[#EBD0A2]";
    if (status === "needs_revision" || status === "delayed") return "bg-[#FBEAEA] text-[#962626] border-[#E8C5C5]";
    return "bg-[#E3F2EE] text-[#0F6B5B] border-[#B7DEC9]";
  };

  return (
    <div className="space-y-5">
      <Banner banner={banner} onClose={() => setBanner(null)} />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total Goals", value: goals.length, tone: "text-[#122620]" },
          { label: "Awaiting Review", value: awaitingCount, tone: "text-[#B4690E]" },
          { label: "Needs Revision", value: revisionCount, tone: "text-[#962626]" },
          { label: "Verified Complete", value: completedCount, tone: "text-[#1C8A43]" },
        ].map((k) => (
          <div key={k.label} className="p-3.5 rounded-xl bg-white border border-[#DDD6C8]">
            <p className="text-[11.5px] text-[#5C6E68]">{k.label}</p>
            <p className={`text-[22px] font-bold mt-0.5 ${k.tone}`}>{k.value}</p>
          </div>
        ))}
      </div>

      <Card
        title="Student Goal Monitoring"
        subtitle="Assign structured goals with milestones, track live student progress, verify evidence, and leave feedback"
        action={
          <button
            onClick={() => setShowAssign((v) => !v)}
            className="px-3.5 py-1.5 rounded-lg bg-[#122620] text-[#F4F1EA] text-[12px] font-medium"
          >
            {showAssign ? "Close Form" : "+ Assign Goal"}
          </button>
        }
      >
        {showAssign && roster.length > 0 && (
          <form onSubmit={assignGoal} className="mb-5 p-4 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
            <select value={newStudentId} onChange={(e) => setNewStudentId(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white">
              {roster.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
            </select>
            <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white">
              <option value="skill">Skill Building</option>
              <option value="placement">Placement Prep</option>
              <option value="academic">Academic</option>
              <option value="project">Project</option>
              <option value="certification">Certification</option>
            </select>
            <input required placeholder="Goal title (e.g., Deploy Full-Stack Capstone Project)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white" />
            <input type="date" value={newTargetDate} onChange={(e) => setNewTargetDate(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white" />
            <textarea rows={2} placeholder="Goal description / expectations…" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white sm:col-span-2" />
            <textarea rows={2} placeholder="Milestones (one per line, e.g. Build REST API&#10;Write unit tests&#10;Deploy demo)" value={newMilestones} onChange={(e) => setNewMilestones(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white sm:col-span-2" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#0F6B5B] text-white font-medium w-fit">Assign &amp; Notify Student</button>
          </form>
        )}

        <div className="flex flex-wrap gap-1.5 mb-4">
          {[
            { id: "all", label: `All (${goals.length})` },
            { id: "awaiting_review", label: `Awaiting Review (${awaitingCount})` },
            { id: "in_progress", label: "In Progress" },
            { id: "needs_revision", label: `Needs Revision (${revisionCount})` },
            { id: "completed", label: `Completed (${completedCount})` },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1 rounded-full text-[11.5px] font-medium border transition-colors ${
                statusFilter === f.id
                  ? "bg-[#122620] text-[#F4F1EA] border-[#122620]"
                  : "bg-white text-[#3E524C] border-[#DDD6C8] hover:border-[#0F6B5B]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? <Empty title="No goals in this view" desc="Goals created by assigned students or assigned by you will appear here." /> : (
          <div className="space-y-4">
            {filtered.map((g) => (
              <div key={g.id} className="p-4 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] space-y-3 text-[12.5px]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-[13.5px] text-[#122620]">{g.student_name}: {g.title}</p>
                      <span className="px-2 py-0.5 rounded bg-white border border-[#DDD6C8] text-[10.5px] capitalize text-[#5C6E68]">{g.category}</span>
                    </div>
                    {g.target_date && (
                      <p className="text-[11.5px] text-[#6B7B75] mt-0.5">Target Date: {new Date(g.target_date).toLocaleDateString()}</p>
                    )}
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full border uppercase text-[10.5px] font-semibold ${badgeTone(g.status)}`}>
                    {g.status.replace("_", " ")} · {Math.round(g.progress_pct)}%
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="h-2 rounded-full bg-[#E5DFD3] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, Math.max(0, g.progress_pct))}%`,
                      background: g.status === "completed" ? "#1C8A43" : g.status === "needs_revision" ? "#B43434" : "#0F6B5B",
                    }}
                  />
                </div>

                {g.description && <p className="text-[#3E524C]">{g.description}</p>}

                {/* Milestones Checklist */}
                {g.milestones && g.milestones.length > 0 && (
                  <div className="bg-white rounded-lg border border-[#E5DFD3] p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6E68] mb-1.5">
                      Milestones ({g.milestones.filter((m) => m.is_completed).length}/{g.milestones.length})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {g.milestones.map((m) => (
                        <div key={m.id} className="flex items-center gap-2 text-[12px]">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] border ${
                            m.is_completed ? "bg-[#E3F4ED] border-[#1C8A43] text-[#1C8A43]" : "bg-[#FAF8F4] border-[#C9C2B3] text-[#9AA6A2]"
                          }`}>
                            {m.is_completed ? "✓" : "○"}
                          </span>
                          <span className={m.is_completed ? "line-through text-[#6B7B75]" : "text-[#122620]"}>{m.title}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {g.evidence_text && (
                  <div className="p-2.5 rounded-lg bg-[#E3F2EE] border border-[#C5E0D9] text-[#0B5D40]">
                    <strong>Student Evidence:</strong> {g.evidence_text}
                  </div>
                )}

                {/* Feedback History */}
                {g.feedback && g.feedback.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6E68]">Feedback History</p>
                    {g.feedback.map((fb) => (
                      <div key={fb.id} className="px-3 py-2 rounded-lg bg-white border border-[#E5DFD3] text-[12px] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[#274038]">{fb.comment}</span>
                        <span className="text-[10.5px] text-[#6B7B75]">
                          {fb.verified && <strong className="text-[#1C8A43] mr-1.5">✓ Verified</strong>}
                          {fb.created_at ? new Date(fb.created_at).toLocaleDateString() : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Review Controls */}
                <div className="space-y-2 pt-1">
                  <input
                    placeholder="Write faculty feedback for the student…"
                    value={comment[g.id] || ""}
                    onChange={(e) => setComment((p) => ({ ...p, [g.id]: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white text-[12.5px]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => review(g.id, "completed", true)} className="px-3 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12px] font-medium">
                      Verify &amp; Complete
                    </button>
                    <button onClick={() => review(g.id, "needs_revision", false)} className="px-3 py-1.5 rounded-lg border border-[#EBC2C2] bg-white text-[#962626] text-[12px] font-medium">
                      Needs Revision
                    </button>
                    <button onClick={() => review(g.id, "in_progress", false)} className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white text-[#3E524C] text-[12px]">
                      Send Encouragement
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
