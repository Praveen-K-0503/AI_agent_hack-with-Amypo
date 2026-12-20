import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { Search, Plus, X, CheckCircle2, AlertCircle, Eye, EyeOff } from "lucide-react";
import { getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";
import { SkeletonCard } from "./ui/PortalPrimitives";
import { useToast } from "./ui/ToastProvider";

interface MentorRef {
  faculty_id: string;
  name: string;
  email?: string | null;
  department?: string | null;
  course_name?: string | null;
}

interface StudentRef {
  student_id: string;
  name: string;
  email?: string | null;
  department?: string | null;
  course_name?: string | null;
}

interface AdminStudent {
  id: string;
  username: string;
  full_name: string;
  email?: string | null;
  department: string;
  phone?: string | null;
  role: string;
  is_active: boolean;
  created_at?: string | null;
  reg_no?: string | null;
  semester?: number | null;
  leetcode_username?: string | null;
  leetcode_solved?: number | null;
  gpa?: number | null;
  attendance_pct?: number | null;
  active_warnings: number;
  goals_count: number;
  resumes_count: number;
  assigned_faculty: MentorRef[];
}

interface AdminFaculty {
  id: string;
  username: string;
  full_name: string;
  email?: string | null;
  department: string;
  phone?: string | null;
  role: string;
  is_active: boolean;
  created_at?: string | null;
  assigned_students_count: number;
  assigned_students: StudentRef[];
  mentorship_sessions_count: number;
}

interface DirectorySummary {
  total_students: number;
  active_students: number;
  total_faculty: number;
  active_faculty: number;
  total_assignments: number;
  active_warnings: number;
  avg_gpa?: number | null;
  avg_attendance?: number | null;
}

interface StudentDetail {
  student: {
    id: string;
    full_name: string;
    email?: string | null;
    department: string;
    phone?: string | null;
    is_active: boolean;
    leetcode_username?: string | null;
    reg_no?: string | null;
    semester?: number | null;
  };
  assigned_faculty: MentorRef[];
  academics: { semester: number; gpa?: number | null; cgpa?: number | null }[];
  warnings: { id: string; category: string; severity: string; status: string; reason: string }[];
  goals: { id: string; title: string; status: string; progress_pct: number }[];
  leetcode?: {
    username: string;
    total_solved: number;
    easy_solved: number;
    medium_solved: number;
    hard_solved: number;
    current_streak: number;
    synced_at?: string | null;
  } | null;
}

export function AdminPeoplePanel() {
  const { hasPermission, token } = useAuth();
  const { showToast } = useToast();
  const canManage = hasPermission("operators:manage");

  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [bTitle, setBTitle] = useState("");
  const [bMessage, setBMessage] = useState("");
  const [bAudience, setBAudience] = useState<"all" | "students" | "faculty">("all");
  const [bSendEmail, setBSendEmail] = useState(true);
  const [bSending, setBSending] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{ configured?: boolean; sender?: string; triggers?: { event: string; recipients: string }[] } | null>(null);
  const [testingEmail, setTestingEmail] = useState(false);

  const openBroadcast = async () => {
    setBroadcastOpen(true);
    if (!emailStatus && token) {
      axios
        .get(getApiUrl("/api/v1/admin/notifications/config"), {
          headers: { Authorization: `Bearer ${token}` },
        })
        .then((r) => setEmailStatus(r.data))
        .catch(() => {});
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || bTitle.trim().length < 3 || bMessage.trim().length < 5) return;
    setBSending(true);
    try {
      const res = await axios.post(
        getApiUrl("/api/v1/admin/announcements"),
        { title: bTitle.trim(), message: bMessage.trim(), audience: bAudience, send_email: bSendEmail },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      showToast(
        `Broadcast sent to ${res.data.notified_users} user(s)` +
          (res.data.emailed_recipients > 0 ? ` · ${res.data.emailed_recipients} email(s) queued` : ""),
        "success"
      );
      setBTitle("");
      setBMessage("");
      setBroadcastOpen(false);
    } catch (err: any) {
      showToast(err?.response?.data?.detail || "Failed to send campus broadcast", "error");
    } finally {
      setBSending(false);
    }
  };

  const handleTestEmail = async () => {
    if (!token) return;
    setTestingEmail(true);
    try {
      const res = await axios.post(
        getApiUrl("/api/v1/admin/notifications/test-email"),
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data?.sent) {
        showToast(`Test email sent to ${(res.data.delivered_to || []).join(", ")}`, "success");
      } else {
        showToast(res.data?.reason || "Email delivery failed", "error");
      }
    } catch {
      showToast("Failed to trigger test email", "error");
    } finally {
      setTestingEmail(false);
    }
  };

  const [view, setView] = useState<"students" | "faculty">("students");
  const [summary, setSummary] = useState<DirectorySummary | null>(null);
  const [students, setStudents] = useState<AdminStudent[]>([]);
  const [faculty, setFaculty] = useState<AdminFaculty[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [assignModal, setAssignModal] = useState<{ studentId?: string; facultyId?: string } | null>(null);
  const [assignCourse, setAssignCourse] = useState("");

  const [resetModal, setResetModal] = useState<{ id: string; name: string } | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showResetPwd, setShowResetPwd] = useState(false);

  const loadDirectory = useCallback(async () => {
    if (!canManage) return;
    setLoading(true);
    try {
      const res = await axios.get(getApiUrl("/api/v1/admin/directory"));
      setSummary(res.data.summary);
      setStudents(Array.isArray(res.data.students) ? res.data.students : []);
      setFaculty(Array.isArray(res.data.faculty) ? res.data.faculty : []);
    } catch (err: any) {
      const detailMsg = err?.response?.data?.detail;
      setBanner({ type: "error", text: typeof detailMsg === "string" ? detailMsg : "Unable to load directory." });
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => s.department && set.add(s.department));
    faculty.forEach((f) => f.department && set.add(f.department));
    return Array.from(set).sort();
  }, [students, faculty]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (deptFilter !== "all" && s.department !== deptFilter) return false;
      if (statusFilter === "active" && !s.is_active) return false;
      if (statusFilter === "inactive" && s.is_active) return false;
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        (s.email || "").toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q) ||
        (s.reg_no || "").toLowerCase().includes(q) ||
        (s.leetcode_username || "").toLowerCase().includes(q)
      );
    });
  }, [students, search, deptFilter, statusFilter]);

  const filteredFaculty = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faculty.filter((f) => {
      if (deptFilter !== "all" && f.department !== deptFilter) return false;
      if (statusFilter === "active" && !f.is_active) return false;
      if (statusFilter === "inactive" && f.is_active) return false;
      if (!q) return true;
      return (
        f.full_name.toLowerCase().includes(q) ||
        (f.email || "").toLowerCase().includes(q) ||
        f.department.toLowerCase().includes(q)
      );
    });
  }, [faculty, search, deptFilter, statusFilter]);

  if (!canManage) return null;

  const toggleStatus = async (id: string, name: string, currentlyActive: boolean) => {
    setBusyId(id);
    setBanner(null);
    try {
      await axios.patch(getApiUrl(`/api/v1/operator/${id}/status`), { is_active: !currentlyActive });
      setBanner({
        type: "success",
        text: currentlyActive ? `Suspended ${name}. Active sessions revoked.` : `Reactivated ${name}.`,
      });
      await loadDirectory();
    } catch (err: any) {
      setBanner({ type: "error", text: err?.response?.data?.detail || "Could not update status." });
    } finally {
      setBusyId(null);
    }
  };

  const openStudentDetail = async (studentId: string) => {
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await axios.get<StudentDetail>(getApiUrl(`/api/v1/admin/students/${studentId}`));
      setDetail(res.data);
    } catch (err: any) {
      setBanner({ type: "error", text: err?.response?.data?.detail || "Unable to load profile." });
    } finally {
      setDetailLoading(false);
    }
  };

  const submitAssignment = async () => {
    if (!assignModal?.studentId || !assignModal?.facultyId) return;
    setBusyId("assign");
    setBanner(null);
    try {
      await axios.post(getApiUrl("/api/v1/admin/assignments"), {
        student_id: assignModal.studentId,
        faculty_id: assignModal.facultyId,
        course_name: assignCourse.trim() || undefined,
      });
      setBanner({ type: "success", text: "Mentor assigned." });
      setAssignModal(null);
      setAssignCourse("");
      await loadDirectory();
    } catch (err: any) {
      setBanner({ type: "error", text: err?.response?.data?.detail || "Failed to assign mentor." });
    } finally {
      setBusyId(null);
    }
  };

  const removeAssignment = async (facultyId: string, studentId: string) => {
    setBusyId(`${facultyId}-${studentId}`);
    setBanner(null);
    try {
      await axios.delete(getApiUrl(`/api/v1/admin/assignments/${facultyId}/${studentId}`));
      setBanner({ type: "success", text: "Mentor removed." });
      await loadDirectory();
      if (detail?.student.id === studentId) await openStudentDetail(studentId);
    } catch (err: any) {
      setBanner({ type: "error", text: err?.response?.data?.detail || "Failed to remove mentor." });
    } finally {
      setBusyId(null);
    }
  };

  const submitPasswordReset = async () => {
    if (!resetModal || newPassword.length < 8) {
      setBanner({ type: "error", text: "Use at least 8 characters." });
      return;
    }
    setBusyId(resetModal.id);
    setBanner(null);
    try {
      const res = await axios.post(getApiUrl(`/api/v1/admin/operators/${resetModal.id}/reset-password`), {
        new_password: newPassword,
      });
      setBanner({
        type: "success",
        text: `Password reset for ${resetModal.name}. ${res.data.revoked_sessions} session(s) revoked.`,
      });
      setResetModal(null);
      setNewPassword("");
    } catch (err: any) {
      setBanner({ type: "error", text: err?.response?.data?.detail || "Password reset failed." });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6" style={{ borderBottom: "1px solid var(--border)" }}>
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#122620]">People</h1>
          <p className="text-[13.5px] mt-1" style={{ color: "var(--text-muted)" }}>
            Students, faculty, and mentor assignments.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadDirectory}
            disabled={loading}
            className="text-[13px] font-medium text-[#5E706A] hover:text-[#122620] transition-colors"
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
          <button
            onClick={openBroadcast}
            className="btn-ghost h-9 px-3.5 text-[13px]"
          >
            Broadcast message
          </button>
          <button
            onClick={() => setAssignModal({})}
            className="btn-primary h-9 px-4 text-[13px]"
          >
            Assign mentor
          </button>
        </div>
      </header>

      {/* Open Hairline Figures */}
      {summary && (
        <div
          className="stagger-1 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x"
          style={{ borderBottom: "1px solid var(--border)", borderColor: "var(--border)" }}
        >
          {[
            { label: "Students", value: summary.total_students, note: `${summary.active_students} active` },
            { label: "Faculty", value: summary.total_faculty, note: `${summary.active_faculty} active` },
            { label: "Mentor pairs", value: summary.total_assignments, note: "Active links" },
            { label: "Open alerts", value: summary.active_warnings, note: summary.avg_gpa ? `Avg GPA ${summary.avg_gpa}` : "Early warnings" },
          ].map((stat, idx) => (
            <div
              key={stat.label}
              className={`pb-6 pt-2 ${idx === 0 ? "sm:pr-8" : "sm:px-8"} ${idx % 2 === 1 ? "pl-6 sm:pl-8" : ""}`}
              style={{ borderColor: "var(--border)" }}
            >
              <div className="text-[12px]" style={{ color: "var(--text-muted)" }}>{stat.label}</div>
              <div className="text-[32px] font-semibold tracking-[-0.03em] tabular-nums text-[#122620] mt-1">
                {stat.value}
              </div>
              <div className="text-[12px] mt-0.5" style={{ color: "var(--text-muted)" }}>{stat.note}</div>
            </div>
          ))}
        </div>
      )}

      {/* Feedback */}
      {banner && (
        <div
          className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg text-[13px]"
          style={{
            background: banner.type === "error" ? "#FBEAEA" : "#E6F3EE",
            color: banner.type === "error" ? "#8F2424" : "#0E5B42",
          }}
        >
          <span className="inline-flex items-center gap-2">
            {banner.type === "error" ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            {banner.text}
          </span>
          <button onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs + Filters */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="flex gap-6 text-[13.5px]">
            {(
              [
                { id: "students", label: `Students (${filteredStudents.length})` },
                { id: "faculty", label: `Faculty (${filteredFaculty.length})` },
              ] as const
            ).map((tab) => {
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setView(tab.id)}
                  className="pb-3 font-medium relative transition-colors"
                  style={{ color: active ? "#122620" : "#6B7C76" }}
                >
                  {tab.label}
                  {active && <span className="tab-underline-enter absolute left-0 right-0 -bottom-[1px] h-[2px] bg-[#0F6B5B]" />}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 pb-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#7A8C86]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or email"
                className="pl-8 pr-3 h-8 text-[12.5px] rounded-md border bg-white focus:outline-none focus:border-[#0F6B5B]"
                style={{ borderColor: "var(--border)" }}
              />
            </div>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-8 px-2.5 text-[12.5px] rounded-md border bg-white text-[#122620]"
              style={{ borderColor: "var(--border)" }}
            >
              <option value="all">All departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="h-8 px-2.5 text-[12.5px] rounded-md border bg-white text-[#122620]"
              style={{ borderColor: "var(--border)" }}
            >
              <option value="all">Any status</option>
              <option value="active">Active</option>
              <option value="inactive">Suspended</option>
            </select>
          </div>
        </div>

        {/* Borderless Editorial Table */}
        <div className="overflow-x-auto">
          {loading ? (
            <div className="py-4 space-y-3">
              <SkeletonCard rows={3} />
              <SkeletonCard rows={2} />
            </div>
          ) : view === "students" ? (
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="text-[11.5px] font-medium text-[#6B7C76]" style={{ borderBottom: "1px solid var(--border)" }}>
                  <th className="py-2.5 pr-4 font-medium">Name</th>
                  <th className="py-2.5 px-4 font-medium">Department</th>
                  <th className="py-2.5 px-4 font-medium">GPA</th>
                  <th className="py-2.5 px-4 font-medium">Attendance</th>
                  <th className="py-2.5 px-4 font-medium">Mentor</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 pl-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "#EAE4D9" }}>
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-[#7A8C86]">No matching students.</td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => (
                    <tr key={s.id} className="row-interactive">
                      <td className="py-3.5 pr-4">
                        <button
                          onClick={() => openStudentDetail(s.id)}
                          className="font-medium text-[#122620] hover:text-[#0F6B5B] text-left"
                        >
                          {s.full_name}
                        </button>
                        <div className="text-[12px] text-[#6B7C76]">{s.email || s.username}</div>
                      </td>
                      <td className="py-3.5 px-4 text-[#3E524C]">
                        {s.department}
                        {s.semester ? <span className="text-[#7A8C86]"> · S{s.semester}</span> : null}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-[#122620]">
                        {s.gpa != null ? s.gpa.toFixed(2) : "—"}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-[#3E524C]">
                        {s.attendance_pct != null ? `${s.attendance_pct}%` : "—"}
                        {s.active_warnings > 0 && (
                          <span className="ml-2 text-[11.5px] font-medium text-[#962626]">
                            {s.active_warnings} alert{s.active_warnings > 1 ? "s" : ""}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#3E524C]">
                        {s.assigned_faculty.length === 0 ? (
                          <button
                            onClick={() => setAssignModal({ studentId: s.id })}
                            className="text-[12px] text-[#0F6B5B] hover:underline inline-flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3" /> Assign
                          </button>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            {s.assigned_faculty.map((m) => (
                              <span key={m.faculty_id} className="inline-flex items-center gap-1 text-[12.5px] text-[#122620]">
                                {m.name}
                                <button
                                  onClick={() => removeAssignment(m.faculty_id, s.id)}
                                  disabled={busyId === `${m.faculty_id}-${s.id}`}
                                  className="text-[#8A9994] hover:text-[#962626]"
                                  title="Unassign"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[12.5px]" style={{ color: s.is_active ? "#122620" : "#962626" }}>
                          <span className="w-1.5 h-1.5 rounded-full" style={{ background: s.is_active ? "#0F6B5B" : "#B43434" }} />
                          {s.is_active ? "Active" : "Suspended"}
                        </span>
                      </td>
                      <td className="py-3.5 pl-4 text-right whitespace-nowrap space-x-3 text-[12.5px]">
                        <button
                          onClick={() => openStudentDetail(s.id)}
                          className="font-medium text-[#122620] hover:text-[#0F6B5B]"
                        >
                          View
                        </button>
                        <button
                          onClick={() => { setResetModal({ id: s.id, name: s.full_name }); setNewPassword(""); }}
                          className="font-medium text-[#5E706A] hover:text-[#122620]"
                        >
                          Reset password
                        </button>
                        <button
                          onClick={() => toggleStatus(s.id, s.full_name, s.is_active)}
                          disabled={busyId === s.id}
                          className="font-medium hover:underline"
                          style={{ color: s.is_active ? "#962626" : "#0F6B5B" }}
                        >
                          {s.is_active ? "Suspend" : "Restore"}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="text-[11.5px] font-medium text-[#6B7C76]" style={{ borderBottom: "1px solid var(--border)" }}>
                  <th className="py-2.5 pr-4 font-medium">Name</th>
                  <th className="py-2.5 px-4 font-medium">Department</th>
                  <th className="py-2.5 px-4 font-medium">Assigned students</th>
                  <th className="py-2.5 px-4 font-medium">Sessions</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 pl-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "#EAE4D9" }}>
                {filteredFaculty.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-[#7A8C86]">No matching faculty.</td>
                  </tr>
                ) : (
                  filteredFaculty.map((f) => (
                    <tr key={f.id} className="row-interactive">
                      <td className="py-3.5 pr-4">
                        <div className="font-medium text-[#122620]">{f.full_name}</div>
                        <div className="text-[12px] text-[#6B7C76]">{f.email || f.username}</div>
                      </td>
                      <td className="py-3.5 px-4 text-[#3E524C]">{f.department}</td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-2 text-[#122620]">
                          <span className="tabular-nums font-medium">{f.assigned_students_count}</span>
                          {f.assigned_students.slice(0, 3).map((st) => (
                            <span key={st.student_id} className="inline-flex items-center gap-1 text-[12px] text-[#5E706A]">
                              {st.name}
                              <button
                                onClick={() => removeAssignment(f.id, st.student_id)}
                                disabled={busyId === `${f.id}-${st.student_id}`}
                                className="hover:text-[#962626]"
                                title="Unassign"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                          <button
                            onClick={() => setAssignModal({ facultyId: f.id })}
                            className="text-[12px] text-[#0F6B5B] hover:underline"
                          >
                            + Add
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-[#3E524C]">{f.mentorship_sessions_count}</td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[12.5px]" style={{ color: f.is_active ? "#122620" : "#962626" }}>
                          <span className="w-1.5 h-1.5 rounded-full" style={{ background: f.is_active ? "#0F6B5B" : "#B43434" }} />
                          {f.is_active ? "Active" : "Suspended"}
                        </span>
                      </td>
                      <td className="py-3.5 pl-4 text-right whitespace-nowrap space-x-3 text-[12.5px]">
                        <button
                          onClick={() => { setResetModal({ id: f.id, name: f.full_name }); setNewPassword(""); }}
                          className="font-medium text-[#5E706A] hover:text-[#122620]"
                        >
                          Reset password
                        </button>
                        <button
                          onClick={() => toggleStatus(f.id, f.full_name, f.is_active)}
                          disabled={busyId === f.id}
                          className="font-medium hover:underline"
                          style={{ color: f.is_active ? "#962626" : "#0F6B5B" }}
                        >
                          {f.is_active ? "Suspend" : "Restore"}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Assign Modal */}
      {assignModal && (
        <div className="modal-backdrop-enter fixed inset-0 z-50 bg-[#122620]/35 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="modal-panel-enter bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-5" style={{ border: "1px solid var(--border)" }}>
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#122620]">Assign faculty mentor</h3>
              <button onClick={() => setAssignModal(null)} className="text-[#5E706A] hover:text-[#122620]"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3.5">
              <div>
                <label className="text-[12px] font-medium text-[#5E706A] block mb-1">Faculty</label>
                <select
                  value={assignModal.facultyId || ""}
                  onChange={(e) => setAssignModal({ ...assignModal, facultyId: e.target.value })}
                  className="input-field h-10"
                >
                  <option value="">Choose faculty member</option>
                  {faculty.filter((f) => f.is_active).map((f) => (
                    <option key={f.id} value={f.id}>{f.full_name} — {f.department}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#5E706A] block mb-1">Student</label>
                <select
                  value={assignModal.studentId || ""}
                  onChange={(e) => setAssignModal({ ...assignModal, studentId: e.target.value })}
                  className="input-field h-10"
                >
                  <option value="">Choose student</option>
                  {students.filter((s) => s.is_active).map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name} — {s.department}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#5E706A] block mb-1">Subject or focus (optional)</label>
                <input
                  value={assignCourse}
                  onChange={(e) => setAssignCourse(e.target.value)}
                  placeholder="Placement preparation"
                  className="input-field h-10"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setAssignModal(null)} className="btn-ghost">Cancel</button>
              <button
                onClick={submitAssignment}
                disabled={!assignModal.facultyId || !assignModal.studentId || busyId === "assign"}
                className="btn-primary disabled:opacity-50"
              >
                Save assignment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Campus Broadcast Modal */}
      {broadcastOpen && (
        <div className="modal-backdrop-enter fixed inset-0 z-50 bg-[#122620]/30 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="modal-panel-enter bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4" style={{ border: "1px solid var(--border)" }}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-[16px] font-semibold text-[#122620]">Campus Broadcast &amp; Auto-Email</h3>
                <p className="text-[12px] text-[#5E706A]">Send an official notice to Students, Faculty, or All Campus.</p>
              </div>
              <button onClick={() => setBroadcastOpen(false)} className="text-[#5E706A] hover:text-[#122620]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {emailStatus && (
              <div className="p-3 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] text-[12px] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#122620]">
                    Email Delivery: {emailStatus.configured ? "Active" : "Disabled"}
                  </span>
                  <button
                    type="button"
                    onClick={handleTestEmail}
                    disabled={testingEmail}
                    className="text-[11.5px] font-semibold text-[#0F6B5B] hover:underline"
                  >
                    {testingEmail ? "Sending…" : "Send test email"}
                  </button>
                </div>
                {emailStatus.triggers && (
                  <ul className="text-[11px] text-[#5E706A] space-y-0.5">
                    {emailStatus.triggers.map((t, i) => (
                      <li key={i}>• <strong>{t.event}</strong> → {t.recipients}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <form onSubmit={handleSendBroadcast} className="space-y-3">
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  minLength={3}
                  value={bTitle}
                  onChange={(e) => setBTitle(e.target.value)}
                  placeholder="Notice title"
                  className="sm:col-span-2 input-field h-10"
                />
                <select
                  value={bAudience}
                  onChange={(e) => setBAudience(e.target.value as any)}
                  className="input-field h-10"
                >
                  <option value="all">All Campus</option>
                  <option value="students">Students Only</option>
                  <option value="faculty">Faculty Only</option>
                </select>
              </div>
              <textarea
                required
                minLength={5}
                rows={3}
                value={bMessage}
                onChange={(e) => setBMessage(e.target.value)}
                placeholder="Write the official campus announcement…"
                className="input-field"
              />
              <label className="inline-flex items-center gap-2 text-[12.5px] text-[#3E524C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={bSendEmail}
                  onChange={(e) => setBSendEmail(e.target.checked)}
                />
                <span>Automatically email all recipients</span>
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setBroadcastOpen(false)} className="btn-ghost px-4 py-2 text-[13px]">
                  Cancel
                </button>
                <button type="submit" disabled={bSending} className="btn-primary px-4 py-2 text-[13px]">
                  {bSending ? "Broadcasting…" : "Send Broadcast"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetModal && (
        <div className="modal-backdrop-enter fixed inset-0 z-50 bg-[#122620]/35 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="modal-panel-enter bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4" style={{ border: "1px solid var(--border)" }}>
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#122620]">Reset password</h3>
              <button onClick={() => setResetModal(null)} className="text-[#5E706A] hover:text-[#122620]"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-[13px] text-[#5E706A]">
              Set a temporary password for <strong>{resetModal.name}</strong>. Existing sessions will be signed out immediately.
            </p>
            <div className="relative">
              <input
                type={showResetPwd ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="input-field h-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowResetPwd((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 z-10 text-[#7A8A84] hover:text-[#122620]"
                aria-label={showResetPwd ? "Hide password" : "Show password"}
                tabIndex={-1}
              >
                {showResetPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setResetModal(null)} className="btn-ghost">Cancel</button>
              <button
                onClick={submitPasswordReset}
                disabled={newPassword.length < 8 || busyId === resetModal.id}
                className="btn-primary disabled:opacity-50"
              >
                Reset password
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Student Detail Drawer */}
      {(detailLoading || detail) && (
        <div className="modal-backdrop-enter fixed inset-0 z-50 bg-[#122620]/30 backdrop-blur-xs flex justify-end">
          <div className="drawer-enter bg-[#FAF8F4] h-full max-w-md w-full shadow-2xl p-6 overflow-y-auto space-y-6" style={{ borderLeft: "1px solid var(--border)" }}>
            <div className="flex items-center justify-between pb-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <h3 className="text-[15px] font-semibold text-[#122620]">Student record</h3>
              <button onClick={() => { setDetail(null); setDetailLoading(false); }} className="text-[#5E706A] hover:text-[#122620]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading && !detail ? (
              <div className="py-4 space-y-3">
                <SkeletonCard rows={4} />
                <SkeletonCard rows={3} />
              </div>
            ) : detail && (
              <>
                <div>
                  <div className="text-[20px] font-semibold text-[#122620]">{detail.student.full_name}</div>
                  <div className="text-[13px] text-[#5E706A] mt-0.5">{detail.student.email}</div>
                  <div className="text-[12.5px] text-[#7A8C86] mt-1">
                    {detail.student.department}
                    {detail.student.semester ? ` · Semester ${detail.student.semester}` : ""}
                    {detail.student.reg_no ? ` · ${detail.student.reg_no}` : ""}
                  </div>
                </div>

                {detail.leetcode && (
                  <div className="pt-4 space-y-2" style={{ borderTop: "1px solid var(--border)" }}>
                    <div className="text-[12px] font-medium text-[#5E706A]">LeetCode · @{detail.leetcode.username}</div>
                    <div className="grid grid-cols-4 gap-3 text-[13px] tabular-nums">
                      <div><div className="text-[18px] font-semibold text-[#122620]">{detail.leetcode.total_solved}</div><div className="text-[11px] text-[#6B7C76]">Total</div></div>
                      <div><div className="text-[18px] font-semibold text-[#0F6B5B]">{detail.leetcode.easy_solved}</div><div className="text-[11px] text-[#6B7C76]">Easy</div></div>
                      <div><div className="text-[18px] font-semibold text-[#8A4F07]">{detail.leetcode.medium_solved}</div><div className="text-[11px] text-[#6B7C76]">Medium</div></div>
                      <div><div className="text-[18px] font-semibold text-[#962626]">{detail.leetcode.hard_solved}</div><div className="text-[11px] text-[#6B7C76]">Hard</div></div>
                    </div>
                  </div>
                )}

                <div className="pt-4 space-y-2.5" style={{ borderTop: "1px solid var(--border)" }}>
                  <div className="flex items-center justify-between">
                    <h4 className="text-[12.5px] font-medium text-[#5E706A]">Assigned mentors</h4>
                    <button onClick={() => setAssignModal({ studentId: detail.student.id })} className="text-[12px] font-medium text-[#0F6B5B] hover:underline">
                      + Assign
                    </button>
                  </div>
                  {detail.assigned_faculty.length === 0 ? (
                    <p className="text-[13px] text-[#7A8C86]">None assigned.</p>
                  ) : (
                    <div className="divide-y" style={{ borderColor: "#EAE4D9" }}>
                      {detail.assigned_faculty.map((m) => (
                        <div key={m.faculty_id} className="py-2 flex items-center justify-between text-[13px]">
                          <div>
                            <div className="font-medium text-[#122620]">{m.name}</div>
                            <div className="text-[11.5px] text-[#6B7C76]">{m.email}</div>
                          </div>
                          <button onClick={() => removeAssignment(m.faculty_id, detail.student.id)} className="text-[12px] text-[#962626] hover:underline">
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-4 space-y-2.5" style={{ borderTop: "1px solid var(--border)" }}>
                  <h4 className="text-[12.5px] font-medium text-[#5E706A]">Early warnings ({detail.warnings.length})</h4>
                  {detail.warnings.length === 0 ? (
                    <p className="text-[13px] text-[#7A8C86]">No alerts recorded.</p>
                  ) : (
                    <div className="divide-y" style={{ borderColor: "#EAE4D9" }}>
                      {detail.warnings.map((w) => (
                        <div key={w.id} className="py-2.5 text-[12.5px]">
                          <div className="flex justify-between font-medium text-[#962626]">
                            <span className="capitalize">{w.category} · {w.severity}</span>
                            <span className="text-[#6B7C76] font-normal">{w.status}</span>
                          </div>
                          <div className="text-[#3E524C] mt-0.5">{w.reason}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-4 space-y-2.5" style={{ borderTop: "1px solid var(--border)" }}>
                  <h4 className="text-[12.5px] font-medium text-[#5E706A]">Goals ({detail.goals.length})</h4>
                  {detail.goals.length === 0 ? (
                    <p className="text-[13px] text-[#7A8C86]">No goals added yet.</p>
                  ) : (
                    <div className="divide-y" style={{ borderColor: "#EAE4D9" }}>
                      {detail.goals.map((g) => (
                        <div key={g.id} className="py-2 flex justify-between text-[13px]">
                          <span className="text-[#122620]">{g.title}</span>
                          <span className="tabular-nums text-[#0F6B5B] font-medium">{Math.round(g.progress_pct)}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
