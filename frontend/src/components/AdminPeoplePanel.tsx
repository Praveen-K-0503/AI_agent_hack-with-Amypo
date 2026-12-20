import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  Users,
  GraduationCap,
  Briefcase,
  Link2,
  AlertTriangle,
  Search,
  RefreshCw,
  UserCheck,
  UserX,
  KeyRound,
  Eye,
  X,
  Plus,
  CheckCircle2,
  AlertCircle,
  Code2,
} from "lucide-react";
import { getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";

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
  const { hasPermission } = useAuth();
  const canManage = hasPermission("operators:manage");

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

  // Modals
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [assignModal, setAssignModal] = useState<{ studentId?: string; facultyId?: string } | null>(null);
  const [assignCourse, setAssignCourse] = useState("");

  const [resetModal, setResetModal] = useState<{ id: string; name: string } | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const loadDirectory = useCallback(async () => {
    if (!canManage) return;
    setLoading(true);
    try {
      const res = await axios.get(getApiUrl("/api/v1/admin/directory"));
      setSummary(res.data.summary);
      setStudents(Array.isArray(res.data.students) ? res.data.students : []);
      setFaculty(Array.isArray(res.data.faculty) ? res.data.faculty : []);
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setBanner({ type: "error", text: typeof detail === "string" ? detail : "Unable to load campus directory." });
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
        text: currentlyActive
          ? `Suspended "${name}" and revoked active sessions.`
          : `Reactivated "${name}".`,
      });
      await loadDirectory();
    } catch (err: any) {
      setBanner({ type: "error", text: err?.response?.data?.detail || "Failed to update account status." });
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
      setBanner({ type: "error", text: err?.response?.data?.detail || "Unable to load student details." });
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
      setBanner({ type: "success", text: "Faculty mentor assigned successfully." });
      setAssignModal(null);
      setAssignCourse("");
      await loadDirectory();
    } catch (err: any) {
      setBanner({ type: "error", text: err?.response?.data?.detail || "Failed to assign faculty." });
    } finally {
      setBusyId(null);
    }
  };

  const removeAssignment = async (facultyId: string, studentId: string) => {
    setBusyId(`${facultyId}-${studentId}`);
    setBanner(null);
    try {
      await axios.delete(getApiUrl(`/api/v1/admin/assignments/${facultyId}/${studentId}`));
      setBanner({ type: "success", text: "Mentor assignment removed." });
      await loadDirectory();
      if (detail?.student.id === studentId) {
        await openStudentDetail(studentId);
      }
    } catch (err: any) {
      setBanner({ type: "error", text: err?.response?.data?.detail || "Failed to remove assignment." });
    } finally {
      setBusyId(null);
    }
  };

  const submitPasswordReset = async () => {
    if (!resetModal || newPassword.length < 8) {
      setBanner({ type: "error", text: "Temporary password must be at least 8 characters." });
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
        text: `Password reset for "${resetModal.name}". Revoked ${res.data.revoked_sessions} active session(s).`,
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#122620] flex items-center gap-2.5">
            <Users className="w-6 h-6 text-[#0F6B5B]" />
            <span>Students & Faculty Oversight</span>
          </h1>
          <p className="text-[13.5px] mt-1" style={{ color: "var(--text-muted)" }}>
            Inspect campus accounts, manage faculty-student mentorship links, suspend access, and reset passwords.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setAssignModal({})}
            className="btn-primary py-2 px-3.5 text-[12.5px]"
          >
            <Plus className="w-4 h-4" />
            <span>Assign mentor</span>
          </button>
          <button
            onClick={loadDirectory}
            disabled={loading}
            className="btn-ghost py-2 px-3 text-[12.5px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {[
            { label: "Students", value: summary.total_students, sub: `${summary.active_students} active`, icon: GraduationCap, color: "#0F6B5B" },
            { label: "Faculty", value: summary.total_faculty, sub: `${summary.active_faculty} active`, icon: Briefcase, color: "#1F4E79" },
            { label: "Mentor Links", value: summary.total_assignments, sub: "active pairs", icon: Link2, color: "#433878" },
            { label: "Early Warnings", value: summary.active_warnings, sub: "open alerts", icon: AlertTriangle, color: summary.active_warnings > 0 ? "#962626" : "#0B5D40" },
            { label: "Avg GPA", value: summary.avg_gpa ?? "—", sub: "10-pt scale", icon: Users, color: "#0F6B5B" },
            { label: "Avg Attendance", value: summary.avg_attendance != null ? `${summary.avg_attendance}%` : "—", sub: "cohort mean", icon: CheckCircle2, color: "#0B5D40" },
          ].map((kpi) => (
            <div key={kpi.label} className="glass-panel rounded-xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                  {kpi.label}
                </span>
                <kpi.icon className="w-4 h-4" style={{ color: kpi.color }} />
              </div>
              <div className="text-[22px] font-bold mt-1.5 text-[#122620]">{kpi.value}</div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>{kpi.sub}</div>
            </div>
          ))}
        </div>
      )}

      {/* Status Banner */}
      {banner && (
        <div
          className="px-4 py-3 rounded-xl text-[13px] font-medium flex items-center justify-between gap-3"
          style={{
            background: banner.type === "error" ? "#FBEAEA" : "#E3F4ED",
            color: banner.type === "error" ? "#962626" : "#0B5D40",
            border: `1px solid ${banner.type === "error" ? "#F2C6C6" : "#B7DEC9"}`,
          }}
        >
          <span className="flex items-center gap-2">
            {banner.type === "error" ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            {banner.text}
          </span>
          <button onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Card */}
      <div className="glass-panel rounded-xl overflow-hidden">
        {/* Controls Toolbar */}
        <div
          className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div className="inline-flex rounded-lg p-1 bg-[#F1ECE3] self-start">
            <button
              onClick={() => setView("students")}
              className={`px-3.5 py-1.5 rounded-md text-[12.5px] font-semibold transition-colors ${
                view === "students" ? "bg-white text-[#0F6B5B] shadow-sm" : "text-[#5E706A]"
              }`}
            >
              Students ({filteredStudents.length})
            </button>
            <button
              onClick={() => setView("faculty")}
              className={`px-3.5 py-1.5 rounded-md text-[12.5px] font-semibold transition-colors ${
                view === "faculty" ? "bg-white text-[#0F6B5B] shadow-sm" : "text-[#5E706A]"
              }`}
            >
              Faculty ({filteredFaculty.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#7A8C86]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${view}...`}
                className="pl-8 pr-3 py-1.5 text-[12.5px] rounded-lg border bg-white focus:outline-none focus:ring-2 focus:ring-[#0F6B5B]/20"
                style={{ borderColor: "var(--border)" }}
              />
            </div>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-1.5 text-[12.5px] rounded-lg border bg-white text-[#122620]"
              style={{ borderColor: "var(--border)" }}
            >
              <option value="all">All departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-1.5 text-[12.5px] rounded-lg border bg-white text-[#122620]"
              style={{ borderColor: "var(--border)" }}
            >
              <option value="all">All status</option>
              <option value="active">Active</option>
              <option value="inactive">Suspended</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-12 text-center text-[13px] text-[#5E706A]">Loading campus directory…</div>
          ) : view === "students" ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-[#5E706A] bg-[#FAF8F4]" style={{ borderBottom: "1px solid var(--border)" }}>
                  <th className="py-3 px-4 font-semibold">Student</th>
                  <th className="py-3 px-4 font-semibold">Department</th>
                  <th className="py-3 px-4 font-semibold">Academics</th>
                  <th className="py-3 px-4 font-semibold">LeetCode</th>
                  <th className="py-3 px-4 font-semibold">Assigned Mentor</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Controls</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[13px] text-[#7A8C86]">No students match your filters.</td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-[#FAF8F4]/70 transition-colors" style={{ borderBottom: "1px solid var(--border)" }}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[13.5px] text-[#122620]">{s.full_name}</div>
                        <div className="text-[11.5px] text-[#5E706A]">{s.email || s.username}</div>
                        {s.reg_no && <div className="text-[10.5px] mono text-[#7A8C86]">{s.reg_no}</div>}
                      </td>
                      <td className="py-3 px-4 text-[12.5px] text-[#3E524C]">
                        {s.department}
                        {s.semester && <div className="text-[11px] text-[#7A8C86]">Sem {s.semester}</div>}
                      </td>
                      <td className="py-3 px-4 text-[12.5px]">
                        <div>GPA: <strong className="text-[#122620]">{s.gpa ?? "—"}</strong></div>
                        <div className="text-[11.5px] text-[#5E706A]">
                          Att: {s.attendance_pct != null ? `${s.attendance_pct}%` : "—"}
                          {s.active_warnings > 0 && (
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-[#FBEAEA] text-[#962626] text-[10.5px] font-semibold">
                              {s.active_warnings} alert{s.active_warnings > 1 ? "s" : ""}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[12px]">
                        {s.leetcode_username ? (
                          <div className="inline-flex items-center gap-1 text-[#0F6B5B] font-medium">
                            <Code2 className="w-3.5 h-3.5" />
                            <span>{s.leetcode_username}</span>
                            {s.leetcode_solved != null && <span className="text-[#5E706A]">({s.leetcode_solved})</span>}
                          </div>
                        ) : (
                          <span className="text-[#8A9994]">Not linked</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {s.assigned_faculty.map((m) => (
                            <span
                              key={m.faculty_id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#EBF1F6] text-[#1F4E79] border border-[#C4D6E6]"
                            >
                              {m.name}
                              <button
                                onClick={() => removeAssignment(m.faculty_id, s.id)}
                                disabled={busyId === `${m.faculty_id}-${s.id}`}
                                title="Unassign mentor"
                                className="hover:text-[#962626]"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                          <button
                            onClick={() => setAssignModal({ studentId: s.id })}
                            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-medium border border-dashed border-[#0F6B5B] text-[#0F6B5B] hover:bg-[#E3F2EE]"
                          >
                            <Plus className="w-3 h-3" /> Assign
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold"
                          style={{
                            background: s.is_active ? "#E3F4ED" : "#FBEAEA",
                            color: s.is_active ? "#0B5D40" : "#962626",
                          }}
                        >
                          {s.is_active ? "Active" : "Suspended"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openStudentDetail(s.id)}
                            title="View student details"
                            className="p-1.5 rounded-lg border hover:bg-[#E3F2EE] text-[#0F6B5B]"
                            style={{ borderColor: "var(--border)" }}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { setResetModal({ id: s.id, name: s.full_name }); setNewPassword(""); }}
                            title="Reset password"
                            className="p-1.5 rounded-lg border hover:bg-[#FDF2DF] text-[#8A4F07]"
                            style={{ borderColor: "var(--border)" }}
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => toggleStatus(s.id, s.full_name, s.is_active)}
                            disabled={busyId === s.id}
                            title={s.is_active ? "Suspend account" : "Reactivate account"}
                            className="p-1.5 rounded-lg border hover:opacity-80"
                            style={{
                              borderColor: "var(--border)",
                              color: s.is_active ? "#962626" : "#0B5D40",
                            }}
                          >
                            {s.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-[#5E706A] bg-[#FAF8F4]" style={{ borderBottom: "1px solid var(--border)" }}>
                  <th className="py-3 px-4 font-semibold">Faculty Member</th>
                  <th className="py-3 px-4 font-semibold">Department</th>
                  <th className="py-3 px-4 font-semibold">Assigned Students</th>
                  <th className="py-3 px-4 font-semibold">Mentorship Sessions</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Controls</th>
                </tr>
              </thead>
              <tbody>
                {filteredFaculty.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[13px] text-[#7A8C86]">No faculty match your filters.</td>
                  </tr>
                ) : (
                  filteredFaculty.map((f) => (
                    <tr key={f.id} className="hover:bg-[#FAF8F4]/70 transition-colors" style={{ borderBottom: "1px solid var(--border)" }}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[13.5px] text-[#122620]">{f.full_name}</div>
                        <div className="text-[11.5px] text-[#5E706A]">{f.email || f.username}</div>
                      </td>
                      <td className="py-3 px-4 text-[12.5px] text-[#3E524C]">{f.department}</td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          <span className="text-[12px] font-semibold text-[#122620] mr-1">
                            {f.assigned_students_count}
                          </span>
                          {f.assigned_students.slice(0, 4).map((st) => (
                            <span
                              key={st.student_id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#E3F2EE] text-[#0F6B5B] border border-[#B7DEC9]"
                            >
                              {st.name}
                              <button
                                onClick={() => removeAssignment(f.id, st.student_id)}
                                disabled={busyId === `${f.id}-${st.student_id}`}
                                title="Unassign student"
                                className="hover:text-[#962626]"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                          {f.assigned_students_count > 4 && (
                            <span className="text-[11px] text-[#5E706A]">+{f.assigned_students_count - 4} more</span>
                          )}
                          <button
                            onClick={() => setAssignModal({ facultyId: f.id })}
                            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-medium border border-dashed border-[#0F6B5B] text-[#0F6B5B] hover:bg-[#E3F2EE]"
                          >
                            <Plus className="w-3 h-3" /> Add
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[12.5px] font-medium text-[#122620]">
                        {f.mentorship_sessions_count}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold"
                          style={{
                            background: f.is_active ? "#E3F4ED" : "#FBEAEA",
                            color: f.is_active ? "#0B5D40" : "#962626",
                          }}
                        >
                          {f.is_active ? "Active" : "Suspended"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => { setResetModal({ id: f.id, name: f.full_name }); setNewPassword(""); }}
                            title="Reset password"
                            className="p-1.5 rounded-lg border hover:bg-[#FDF2DF] text-[#8A4F07]"
                            style={{ borderColor: "var(--border)" }}
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => toggleStatus(f.id, f.full_name, f.is_active)}
                            disabled={busyId === f.id}
                            title={f.is_active ? "Suspend account" : "Reactivate account"}
                            className="p-1.5 rounded-lg border hover:opacity-80"
                            style={{
                              borderColor: "var(--border)",
                              color: f.is_active ? "#962626" : "#0B5D40",
                            }}
                          >
                            {f.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Assign Faculty <-> Student Modal */}
      {assignModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[#122620]">Assign Faculty Mentor</h3>
              <button onClick={() => setAssignModal(null)} className="text-[#5E706A] hover:text-[#122620]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[12px] font-semibold text-[#3E524C] block mb-1">Faculty Member</label>
                <select
                  value={assignModal.facultyId || ""}
                  onChange={(e) => setAssignModal({ ...assignModal, facultyId: e.target.value })}
                  className="w-full px-3 py-2 text-[13px] rounded-lg border bg-white"
                  style={{ borderColor: "var(--border)" }}
                >
                  <option value="">Select faculty...</option>
                  {faculty.filter((f) => f.is_active).map((f) => (
                    <option key={f.id} value={f.id}>{f.full_name} ({f.department})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[12px] font-semibold text-[#3E524C] block mb-1">Student</label>
                <select
                  value={assignModal.studentId || ""}
                  onChange={(e) => setAssignModal({ ...assignModal, studentId: e.target.value })}
                  className="w-full px-3 py-2 text-[13px] rounded-lg border bg-white"
                  style={{ borderColor: "var(--border)" }}
                >
                  <option value="">Select student...</option>
                  {students.filter((s) => s.is_active).map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name} ({s.department})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[12px] font-semibold text-[#3E524C] block mb-1">Course / Focus (optional)</label>
                <input
                  value={assignCourse}
                  onChange={(e) => setAssignCourse(e.target.value)}
                  placeholder="e.g., Data Structures & Placement Prep"
                  className="w-full px-3 py-2 text-[13px] rounded-lg border"
                  style={{ borderColor: "var(--border)" }}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setAssignModal(null)} className="btn-ghost py-2 px-4 text-[12.5px]">Cancel</button>
              <button
                onClick={submitAssignment}
                disabled={!assignModal.facultyId || !assignModal.studentId || busyId === "assign"}
                className="btn-primary py-2 px-4 text-[12.5px] disabled:opacity-50"
              >
                Save assignment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[#122620]">Reset Password</h3>
              <button onClick={() => setResetModal(null)} className="text-[#5E706A] hover:text-[#122620]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-[12.5px] text-[#5E706A]">
              Set a temporary password for <strong>{resetModal.name}</strong>. All active sessions will be revoked immediately and this action is logged in the audit chain.
            </p>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full px-3 py-2 text-[13px] rounded-lg border"
              style={{ borderColor: "var(--border)" }}
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setResetModal(null)} className="btn-ghost py-2 px-4 text-[12.5px]">Cancel</button>
              <button
                onClick={submitPasswordReset}
                disabled={newPassword.length < 8 || busyId === resetModal.id}
                className="btn-primary py-2 px-4 text-[12.5px] disabled:opacity-50"
              >
                Reset & revoke sessions
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Student Detail Modal */}
      {(detailLoading || detail) && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-end">
          <div className="bg-white h-full max-w-lg w-full shadow-2xl p-6 overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: "var(--border)" }}>
              <h3 className="text-[17px] font-bold text-[#122620]">Student Oversight Profile</h3>
              <button onClick={() => { setDetail(null); setDetailLoading(false); }} className="text-[#5E706A] hover:text-[#122620]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading && !detail ? (
              <div className="py-12 text-center text-[13px] text-[#5E706A]">Loading student profile…</div>
            ) : detail && (
              <>
                <div className="space-y-1">
                  <div className="text-[19px] font-bold text-[#122620]">{detail.student.full_name}</div>
                  <div className="text-[13px] text-[#5E706A]">{detail.student.email}</div>
                  <div className="text-[12px] text-[#7A8C86]">
                    {detail.student.department}
                    {detail.student.semester ? ` · Semester ${detail.student.semester}` : ""}
                    {detail.student.reg_no ? ` · ${detail.student.reg_no}` : ""}
                  </div>
                </div>

                {/* LeetCode */}
                {detail.leetcode && (
                  <div className="p-4 rounded-xl bg-[#FAF8F4] border" style={{ borderColor: "var(--border)" }}>
                    <div className="text-[12px] font-semibold text-[#0F6B5B] uppercase tracking-wider mb-2">
                      LeetCode Snapshot (@{detail.leetcode.username})
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      <div><div className="text-[18px] font-bold">{detail.leetcode.total_solved}</div><div className="text-[10.5px] text-[#5E706A]">Total</div></div>
                      <div><div className="text-[18px] font-bold text-[#0B5D40]">{detail.leetcode.easy_solved}</div><div className="text-[10.5px] text-[#5E706A]">Easy</div></div>
                      <div><div className="text-[18px] font-bold text-[#8A4F07]">{detail.leetcode.medium_solved}</div><div className="text-[10.5px] text-[#5E706A]">Medium</div></div>
                      <div><div className="text-[18px] font-bold text-[#962626]">{detail.leetcode.hard_solved}</div><div className="text-[10.5px] text-[#5E706A]">Hard</div></div>
                    </div>
                  </div>
                )}

                {/* Mentors */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-[13px] font-semibold text-[#122620]">Assigned Mentors</h4>
                    <button
                      onClick={() => setAssignModal({ studentId: detail.student.id })}
                      className="text-[12px] font-semibold text-[#0F6B5B] hover:underline"
                    >
                      + Assign
                    </button>
                  </div>
                  {detail.assigned_faculty.length === 0 ? (
                    <div className="text-[12.5px] text-[#7A8C86]">No faculty mentor assigned yet.</div>
                  ) : (
                    <div className="space-y-2">
                      {detail.assigned_faculty.map((m) => (
                        <div key={m.faculty_id} className="flex items-center justify-between p-2.5 rounded-lg border" style={{ borderColor: "var(--border)" }}>
                          <div>
                            <div className="text-[13px] font-semibold text-[#122620]">{m.name}</div>
                            <div className="text-[11px] text-[#5E706A]">{m.email} · {m.department}</div>
                          </div>
                          <button
                            onClick={() => removeAssignment(m.faculty_id, detail.student.id)}
                            className="text-[11.5px] text-[#962626] font-semibold hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Early Warnings */}
                <div>
                  <h4 className="text-[13px] font-semibold text-[#122620] mb-2">Early Warnings ({detail.warnings.length})</h4>
                  {detail.warnings.length === 0 ? (
                    <div className="text-[12.5px] text-[#7A8C86]">No early warnings recorded.</div>
                  ) : (
                    <div className="space-y-2">
                      {detail.warnings.map((w) => (
                        <div key={w.id} className="p-2.5 rounded-lg bg-[#FBEAEA]/60 border border-[#F2C6C6]">
                          <div className="flex items-center justify-between text-[11.5px] font-semibold text-[#962626]">
                            <span className="uppercase">{w.category} · {w.severity}</span>
                            <span>{w.status}</span>
                          </div>
                          <div className="text-[12px] text-[#3E524C] mt-1">{w.reason}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Goals */}
                <div>
                  <h4 className="text-[13px] font-semibold text-[#122620] mb-2">Goals ({detail.goals.length})</h4>
                  {detail.goals.length === 0 ? (
                    <div className="text-[12.5px] text-[#7A8C86]">No student goals created yet.</div>
                  ) : (
                    <div className="space-y-2">
                      {detail.goals.map((g) => (
                        <div key={g.id} className="p-2.5 rounded-lg border" style={{ borderColor: "var(--border)" }}>
                          <div className="flex justify-between text-[12.5px] font-medium text-[#122620]">
                            <span>{g.title}</span>
                            <span className="text-[#0F6B5B]">{Math.round(g.progress_pct)}%</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[#ECE7DE] mt-1.5 overflow-hidden">
                            <div className="h-full bg-[#0F6B5B]" style={{ width: `${Math.min(100, Math.max(0, g.progress_pct))}%` }} />
                          </div>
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
