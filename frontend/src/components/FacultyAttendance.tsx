import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ClipboardCheck, RefreshCw } from "lucide-react";
import { studentApi, type AttendanceRecordItem } from "../services/studentApi";

interface StudentOption {
  id: string;
  username: string;
  full_name: string;
  email: string | null;
  department: string | null;
}

type FacultyAttendanceRow = AttendanceRecordItem & {
  student_operator_id: string;
  student_name: string;
  updated_at: string | null;
};

export function FacultyAttendance() {
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [records, setRecords] = useState<FacultyAttendanceRow[]>([]);
  const [filterStudent, setFilterStudent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [studentId, setStudentId] = useState("");
  const [semester, setSemester] = useState("1");
  const [subjectName, setSubjectName] = useState("");
  const [classesHeld, setClassesHeld] = useState("");
  const [classesAttended, setClassesAttended] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [stuList, attList] = await Promise.all([
        studentApi.facultyListStudents(),
        studentApi.facultyListAttendance(filterStudent || undefined),
      ]);
      setStudents(stuList);
      setRecords(attList);
      if (stuList.length > 0 && !studentId) {
        setStudentId(stuList[0].id);
      }
    } catch (err) {
      const anyErr = err as { response?: { data?: { detail?: string } }; message?: string };
      setBanner({
        type: "error",
        text: anyErr?.response?.data?.detail || anyErr?.message || "Failed to load faculty attendance data.",
      });
    } finally {
      setLoading(false);
    }
  }, [filterStudent, studentId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) return;
    setSaving(true);
    setBanner(null);
    try {
      await studentApi.facultyUpsertAttendance({
        student_operator_id: studentId,
        semester: Number(semester),
        subject_name: subjectName.trim(),
        classes_held: Number(classesHeld),
        classes_attended: Number(classesAttended),
      });
      setSubjectName("");
      setClassesHeld("");
      setClassesAttended("");
      await load();
      setBanner({ type: "success", text: "Student attendance marked successfully." });
    } catch (err) {
      const anyErr = err as { response?: { data?: { detail?: string } }; message?: string };
      setBanner({
        type: "error",
        text: anyErr?.response?.data?.detail || anyErr?.message || "Could not mark attendance.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-[#122620] flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-[#0F6B5B]" />
            Faculty Attendance Management
          </h1>
          <p className="text-[13px] text-[#5C6E68] mt-0.5">
            Only faculty members can mark or update student attendance. Students see these records read-only.
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DDD6C8] bg-white hover:bg-[#FAF8F4] text-[12.5px] font-medium text-[#3E524C] self-start sm:self-center"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {banner && (
        <div
          className="flex items-start gap-2 px-4 py-3 rounded-lg text-[13px]"
          style={{
            background: banner.type === "success" ? "#E3F4ED" : "#FBEAEA",
            border: `1px solid ${banner.type === "success" ? "#B7DEC9" : "#EBC2C2"}`,
            color: banner.type === "success" ? "#0B5D40" : "#962626",
          }}
        >
          {banner.type === "success" ? <CheckCircle2 className="w-4 h-4 mt-0.5" /> : <AlertCircle className="w-4 h-4 mt-0.5" />}
          <span>{banner.text}</span>
        </div>
      )}

      <section className="bg-white border border-[#DDD6C8] rounded-xl p-5 shadow-sm">
        <h2 className="text-[15px] font-semibold text-[#122620] mb-4">Mark / Update Student Attendance</h2>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="block lg:col-span-2">
            <span className="text-[12px] font-medium text-[#3E524C]">Student</span>
            <select
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
            >
              {students.length === 0 && <option value="">No student accounts found</option>}
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.username}){s.department ? ` — ${s.department}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[12px] font-medium text-[#3E524C]">Semester</span>
            <input
              required
              type="number"
              min={1}
              max={12}
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]"
            />
          </label>
          <label className="block lg:col-span-2">
            <span className="text-[12px] font-medium text-[#3E524C]">Subject Name</span>
            <input
              required
              placeholder="e.g. Database Management Systems"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]"
            />
          </label>
          <label className="block">
            <span className="text-[12px] font-medium text-[#3E524C]">Classes Held</span>
            <input
              required
              type="number"
              min={0}
              value={classesHeld}
              onChange={(e) => setClassesHeld(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]"
            />
          </label>
          <label className="block">
            <span className="text-[12px] font-medium text-[#3E524C]">Classes Attended</span>
            <input
              required
              type="number"
              min={0}
              value={classesAttended}
              onChange={(e) => setClassesAttended(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px]"
            />
          </label>
          <div className="sm:col-span-2 lg:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={saving || !studentId}
              className="px-5 py-2 rounded-lg bg-[#0F6B5B] text-white text-[13px] font-medium hover:bg-[#0B5346] disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save attendance"}
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white border border-[#DDD6C8] rounded-xl p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h2 className="text-[15px] font-semibold text-[#122620]">Recorded Attendance ({records.length})</h2>
          <select
            value={filterStudent}
            onChange={(e) => setFilterStudent(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12.5px] bg-white"
          >
            <option value="">All students</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name} ({s.username})
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <p className="text-[13px] text-[#5C6E68] py-8 text-center">Loading attendance records…</p>
        ) : records.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#DDD6C8] bg-[#FAF8F4] px-6 py-8 text-center">
            <p className="text-[13.5px] font-semibold text-[#122620]">No attendance records yet</p>
            <p className="text-[12px] text-[#5C6E68] mt-1">Select a student above and save attendance to populate records.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[#DDD6C8] text-left text-[#5C6E68]">
                  <th className="py-2 pr-3">Student</th>
                  <th className="py-2 pr-3">Sem</th>
                  <th className="py-2 pr-3">Subject</th>
                  <th className="py-2 pr-3">Attended / Held</th>
                  <th className="py-2 pr-3">Percentage</th>
                  <th className="py-2">Source</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id} className="border-b border-[#EFEAE0]">
                    <td className="py-2.5 pr-3 font-medium text-[#122620]">{r.student_name}</td>
                    <td className="py-2.5 pr-3">{r.semester}</td>
                    <td className="py-2.5 pr-3">{r.subject_name}</td>
                    <td className="py-2.5 pr-3">{r.classes_attended} / {r.classes_held}</td>
                    <td className={`py-2.5 pr-3 font-semibold ${r.attendance_pct >= 75 ? "text-[#0B5D40]" : "text-[#962626]"}`}>
                      {r.attendance_pct}%
                    </td>
                    <td className="py-2.5 text-[11.5px] text-[#0F6B5B] font-medium">
                      {r.entry_source.replace("_", " ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
