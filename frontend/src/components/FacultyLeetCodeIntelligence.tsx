import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Code2,
  ExternalLink,
  Flame,
  LineChart as LineChartIcon,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  facultyApi,
  type LeetCodeSkillGap,
  type LeetCodeTimelineResponse,
  type StudentLeetCodeIntelligence,
} from "../services/facultyApi";

interface FacultyLeetCodeIntelligenceProps {
  studentId: string;
  onBack?: () => void;
}

type IntelTab =
  | "overview"
  | "skills"
  | "consistency"
  | "difficulty"
  | "timeline"
  | "readiness"
  | "recommendations";

function sourceBadge(source: string) {
  switch (source) {
    case "live_sync":
      return { label: "Live Synced Data", bg: "bg-[#E3F4ED]", text: "text-[#0B5D40]", border: "border-[#B7DEC9]" };
    case "cached":
      return { label: "Previously Synced", bg: "bg-[#EBF3F7]", text: "text-[#234964]", border: "border-[#C4DAE5]" };
    case "manual_submission":
      return { label: "Student-Submitted", bg: "bg-[#FDF2DF]", text: "text-[#8A4F07]", border: "border-[#EBD0A2]" };
    default:
      return { label: "Unavailable", bg: "bg-[#FBEAEA]", text: "text-[#962626]", border: "border-[#E8C5C5]" };
  }
}

export function FacultyLeetCodeIntelligence({ studentId, onBack }: FacultyLeetCodeIntelligenceProps) {
  const [data, setData] = useState<StudentLeetCodeIntelligence | null>(null);
  const [timeline, setTimeline] = useState<LeetCodeTimelineResponse | null>(null);
  const [tab, setTab] = useState<IntelTab>("overview");
  const [role, setRole] = useState("sde");
  const [range, setRange] = useState("30d");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Target assignment modal / inline form
  const [targetTopic, setTargetTopic] = useState<LeetCodeSkillGap | null>(null);
  const [targetCount, setTargetCount] = useState(10);
  const [targetDiff, setTargetDiff] = useState("medium");
  const [targetDue, setTargetDue] = useState("");
  const [targetComment, setTargetComment] = useState("");
  const [assignGoal, setAssignGoal] = useState(true);

  // Manual fallback snapshot state
  const [mHandle, setMHandle] = useState("");
  const [mTotal, setMTotal] = useState(0);
  const [mEasy, setMEasy] = useState(0);
  const [mMed, setMMed] = useState(0);
  const [mHard, setMHard] = useState(0);
  const [mStreak, setMStreak] = useState(0);
  const [mRating, setMRating] = useState("");
  const [mNotes, setMNotes] = useState("");

  // Per-recommendation edit state
  const [recTargets, setRecTargets] = useState<Record<string, number>>({});
  const [recNotes, setRecNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await facultyApi.getStudentLeetCode(studentId, role);
      setData(res);
      setMHandle(res.profile.leetcode_username || "");
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail || "Unable to load student LeetCode intelligence.";
      setBanner({ type: "error", text: msg });
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [studentId, role]);

  const loadTimeline = useCallback(async () => {
    try {
      const res = await facultyApi.getStudentLeetCodeTimeline(
        studentId,
        range,
        range === "custom" ? customStart || undefined : undefined,
        range === "custom" ? customEnd || undefined : undefined
      );
      setTimeline(res);
    } catch {
      setTimeline(null);
    }
  }, [studentId, range, customStart, customEnd]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (tab === "timeline" || tab === "overview") {
      loadTimeline();
    }
  }, [tab, loadTimeline]);

  const handleSync = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      const res = await facultyApi.syncStudentLeetCode(studentId);
      await load();
      await loadTimeline();
      setBanner({ type: "success", text: `Live LeetCode sync complete (${res.total_solved} solved recorded).` });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail || "Live LeetCode sync failed. You can record student-submitted stats below.";
      setBanner({ type: "error", text: msg });
    } finally {
      setSyncing(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await facultyApi.recordManualLeetCodeSnapshot(studentId, {
        leetcode_username: mHandle.trim() || undefined,
        total_solved: Number(mTotal),
        easy_solved: Number(mEasy),
        medium_solved: Number(mMed),
        hard_solved: Number(mHard),
        current_streak: Number(mStreak),
        longest_streak: Number(mStreak),
        contest_rating: mRating ? Number(mRating) : undefined,
        notes: mNotes.trim() || undefined,
      });
      setShowManual(false);
      setMNotes("");
      await load();
      await loadTimeline();
      setBanner({ type: "success", text: "Student-submitted snapshot saved and clearly labeled." });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail || "Could not save manual snapshot.";
      setBanner({ type: "error", text: msg });
    }
  };

  const handleAssignTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetTopic) return;
    try {
      await facultyApi.createLeetCodeTopicTarget(studentId, {
        topic_name: targetTopic.topic_name,
        target_count: Number(targetCount),
        difficulty_focus: targetDiff,
        comment: targetComment.trim() || undefined,
        due_date: targetDue ? new Date(targetDue).toISOString() : undefined,
        assign_as_goal: assignGoal,
      });
      setTargetTopic(null);
      setTargetComment("");
      setTargetDue("");
      await load();
      setBanner({
        type: "success",
        text: assignGoal
          ? `Target assigned for ${targetTopic.topic_name}, added to Student Goals & student notified.`
          : `Practice target saved for ${targetTopic.topic_name}.`,
      });
    } catch {
      setBanner({ type: "error", text: "Could not save topic target." });
    }
  };

  const handleRecAction = async (recId: string, action: "accept" | "reject" | "complete") => {
    try {
      await facultyApi.actOnLeetCodeRecommendation(studentId, recId, {
        action,
        suggested_target: recTargets[recId],
        faculty_note: recNotes[recId]?.trim() || undefined,
        assign_as_goal: action === "accept",
      });
      await load();
      setBanner({ type: "success", text: `Recommendation ${action === "accept" ? "accepted & assigned to student" : action + "ed"}.` });
    } catch {
      setBanner({ type: "error", text: "Failed to update recommendation." });
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#DDD6C8] rounded-xl p-10 text-center text-[13px] text-[#5C6E68]">
        Loading LeetCode Coding Intelligence…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white border border-[#DDD6C8] rounded-xl p-8 space-y-3">
        {onBack && (
          <button onClick={onBack} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#0F6B5B] hover:underline">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Student Selection
          </button>
        )}
        <p className="text-[13.5px] text-[#962626]">{banner?.text || "Unable to access this student's LeetCode intelligence."}</p>
      </div>
    );
  }

  const badge = sourceBadge(data.profile.source_type);
  const ov = data.overview;
  const diffPie = [
    { name: "Easy", value: ov.easy_solved, color: "#1C8A43" },
    { name: "Medium", value: ov.medium_solved, color: "#B4690E" },
    { name: "Hard", value: ov.hard_solved, color: "#B43434" },
  ].filter((x) => x.value > 0);

  const heatColor = (c: number) => {
    if (c <= 0) return "#EFEAE0";
    if (c === 1) return "#B7DEC9";
    if (c <= 3) return "#53A88B";
    if (c <= 6) return "#0F6B5B";
    return "#122620";
  };

  const navTabs: { id: IntelTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "overview", label: "Overview", icon: Code2 },
    { id: "skills", label: "DSA Skill Gaps", icon: BarChart3 },
    { id: "consistency", label: "Consistency", icon: Flame },
    { id: "difficulty", label: "Difficulty", icon: Activity },
    { id: "timeline", label: "Growth Timeline", icon: LineChartIcon },
    { id: "readiness", label: "Placement Prep", icon: Briefcase },
    { id: "recommendations", label: `Recommendations (${data.recommendations.filter((r) => r.status === "pending").length})`, icon: Sparkles },
  ];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-[#DDD6C8] rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            {onBack && (
              <button onClick={onBack} className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0F6B5B] hover:underline mb-1">
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Student Selection
              </button>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[17px] font-bold text-[#122620]">
                LeetCode Coding Intelligence — {data.student.full_name}
              </h2>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}>
                {badge.label}
              </span>
            </div>
            <p className="text-[12.5px] text-[#5C6E68]">
              Reg: <strong>{data.student.roll_number || "N/A"}</strong> · {data.student.department || "Department N/A"}
              {data.student.year ? ` · Year ${data.student.year}` : ""}
              {data.profile.leetcode_username ? ` · Handle: @${data.profile.leetcode_username}` : " · Not linked"}
              {data.profile.last_synced_at
                ? ` · Last sync: ${new Date(data.profile.last_synced_at).toLocaleString()}`
                : " · Never synced"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data.profile.profile_url && (
              <a
                href={data.profile.profile_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white hover:bg-[#FAF8F4] text-[12px] font-medium text-[#122620]"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Profile
              </a>
            )}
            <button
              onClick={() => setShowManual((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white hover:bg-[#FAF8F4] text-[12px] font-medium text-[#3E524C]"
            >
              <Plus className="w-3.5 h-3.5" /> Student-Submitted Stats
            </button>
            <button
              onClick={handleSync}
              disabled={syncing || !data.profile.leetcode_username}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12px] font-medium hover:bg-[#0B5D40] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing…" : "Sync Live Data"}
            </button>
          </div>
        </div>

        {banner && (
          <div
            className={`flex items-start justify-between gap-3 px-3.5 py-2.5 rounded-lg text-[12.5px] border ${
              banner.type === "success"
                ? "bg-[#E3F4ED] border-[#B7DEC9] text-[#0B5D40]"
                : "bg-[#FBEAEA] border-[#EBC2C2] text-[#962626]"
            }`}
          >
            <span className="flex items-center gap-2">
              {banner.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              {banner.text}
            </span>
            <button onClick={() => setBanner(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
          </div>
        )}

        {/* Manual / Fallback Snapshot Form */}
        {showManual && (
          <form onSubmit={handleManualSubmit} className="p-4 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
            <div className="col-span-2 sm:col-span-4">
              <p className="font-semibold text-[#122620]">Record Student-Submitted Statistics (Fallback)</p>
              <p className="text-[11.5px] text-[#5C6E68]">Clearly stored and displayed as <strong>Student-Submitted</strong> — use when live LeetCode sync is unavailable.</p>
            </div>
            <label className="space-y-1"><span className="text-[#5C6E68]">Username</span><input value={mHandle} onChange={(e) => setMHandle(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" /></label>
            <label className="space-y-1"><span className="text-[#5C6E68]">Total Solved</span><input type="number" min={0} value={mTotal} onChange={(e) => setMTotal(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" /></label>
            <label className="space-y-1"><span className="text-[#5C6E68]">Easy</span><input type="number" min={0} value={mEasy} onChange={(e) => setMEasy(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" /></label>
            <label className="space-y-1"><span className="text-[#5C6E68]">Medium</span><input type="number" min={0} value={mMed} onChange={(e) => setMMed(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" /></label>
            <label className="space-y-1"><span className="text-[#5C6E68]">Hard</span><input type="number" min={0} value={mHard} onChange={(e) => setMHard(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" /></label>
            <label className="space-y-1"><span className="text-[#5C6E68]">Streak (days)</span><input type="number" min={0} value={mStreak} onChange={(e) => setMStreak(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" /></label>
            <label className="space-y-1"><span className="text-[#5C6E68]">Contest Rating</span><input type="number" placeholder="Optional" value={mRating} onChange={(e) => setMRating(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" /></label>
            <label className="space-y-1 col-span-2 sm:col-span-4"><span className="text-[#5C6E68]">Verification Notes / Evidence Reference</span><input value={mNotes} onChange={(e) => setMNotes(e.target.value)} placeholder="e.g., Screenshot verified during mentoring session" className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" /></label>
            <button type="submit" className="col-span-2 sm:col-span-4 w-fit px-4 py-1.5 rounded-lg bg-[#122620] text-[#F4F1EA] font-medium">Save Student-Submitted Snapshot</button>
          </form>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#EFEAE0]">
          {navTabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors ${
                  active
                    ? "bg-[#122620] text-[#F4F1EA] border-[#122620]"
                    : "bg-[#FAF8F4] text-[#3E524C] border-[#E5DFD3] hover:border-[#0F6B5B]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {[
          { label: "Total Solved", value: ov.total_solved, tone: "text-[#122620]" },
          { label: "Easy", value: ov.easy_solved, tone: "text-[#1C8A43]" },
          { label: "Medium", value: ov.medium_solved, tone: "text-[#B4690E]" },
          { label: "Hard", value: ov.hard_solved, tone: "text-[#962626]" },
          { label: "Current Streak", value: `${ov.current_streak}d`, tone: "text-[#0F6B5B]" },
          { label: "Contest Rating", value: ov.contest_rating ?? "N/A", tone: "text-[#122620]" },
          { label: "Limited Topics", value: ov.limited_topics_count, tone: "text-[#B4690E]" },
          { label: "Snapshots", value: data.profile.snapshot_count, tone: "text-[#5C6E68]" },
        ].map((k) => (
          <div key={k.label} className="p-3 rounded-xl bg-white border border-[#DDD6C8]">
            <p className="text-[10.5px] text-[#6B7B75] truncate">{k.label}</p>
            <p className={`text-[18px] font-bold mt-0.5 ${k.tone}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* ── OVERVIEW TAB ─────────────────────────────────────────────── */}
      {tab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-[#DDD6C8] rounded-xl p-5">
            <h3 className="text-[14.5px] font-semibold text-[#122620]">Difficulty Breakdown</h3>
            <p className="text-[12px] text-[#5C6E68] mb-3">
              {ov.acceptance_rate !== null ? `Acceptance Rate: ${ov.acceptance_rate}%` : "Acceptance rate unavailable"}
              {ov.ranking ? ` · Global Rank: #${ov.ranking.toLocaleString()}` : ""}
            </p>
            {diffPie.length > 0 ? (
              <div className="h-52 flex items-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={diffPie} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={3}>
                      {diffPie.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-12 text-center text-[12.5px] text-[#6B7B75]">No problem-solving data recorded yet. Click <strong>Sync Live Data</strong> or record student-submitted stats.</p>
            )}
          </div>

          <div className="bg-white border border-[#DDD6C8] rounded-xl p-5 space-y-3">
            <h3 className="text-[14.5px] font-semibold text-[#122620]">Recent Accepted Submissions</h3>
            {ov.recent_submissions.length > 0 ? (
              <div className="space-y-2">
                {ov.recent_submissions.slice(0, 6).map((sub, i) => (
                  <div key={`${sub.title}-${i}`} className="flex items-center justify-between gap-2 text-[12.5px] py-1.5 border-b border-[#EFEAE0] last:border-b-0">
                    {sub.url ? (
                      <a href={sub.url} target="_blank" rel="noreferrer" className="font-medium text-[#0F6B5B] hover:underline truncate">{sub.title}</a>
                    ) : (
                      <span className="font-medium text-[#122620] truncate">{sub.title}</span>
                    )}
                    <span className="text-[11px] text-[#6B7B75] flex-shrink-0">
                      {sub.submitted_at ? new Date(sub.submitted_at).toLocaleDateString() : ""}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-[12.5px] text-[#6B7B75]">No recent accepted submissions available in this snapshot.</p>
            )}
            {ov.badges.length > 0 && (
              <div className="pt-2 border-t border-[#EFEAE0]">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6E68] mb-1.5">Badges</p>
                <div className="flex flex-wrap gap-1.5">
                  {ov.badges.map((b) => (
                    <span key={b} className="px-2 py-0.5 rounded bg-[#FAF8F4] border border-[#DDD6C8] text-[11px] text-[#3E524C]">{b}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── FEATURE 1: DSA SKILL GAP DETECTOR ───────────────────────── */}
      {tab === "skills" && (
        <div className="space-y-5">
          <div className="bg-white border border-[#DDD6C8] rounded-xl p-5">
            <h3 className="text-[15px] font-semibold text-[#122620]">DSA Skill Gap Detector (16 Core Topics)</h3>
            <p className="text-[12px] text-[#5C6E68] mb-4">
              Low problem counts indicate <strong>limited recorded practice</strong>, not proof that a student lacks knowledge. Click <strong>Set Target</strong> to assign a goal directly to the student portal.
            </p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.skill_gaps} margin={{ bottom: 48 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                  <XAxis dataKey="topic_name" tick={{ fontSize: 10 }} angle={-35} textAnchor="end" interval={0} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="problems_solved" name="Solved" fill="#0F6B5B" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="target_count" name="Target" fill="#B4690E" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Inline Target Assignment Form */}
          {targetTopic && (
            <form onSubmit={handleAssignTarget} className="bg-[#FAF8F4] border border-[#B7DEC9] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-[12.5px]">
              <div className="sm:col-span-4 flex items-center justify-between">
                <p className="font-semibold text-[#122620]">Assign Practice Target — {targetTopic.topic_name} (Current: {targetTopic.problems_solved} solved)</p>
                <button type="button" onClick={() => setTargetTopic(null)}><X className="w-4 h-4 text-[#5C6E68]" /></button>
              </div>
              <label className="space-y-1"><span className="text-[11px] text-[#5C6E68]">Target Problems</span><input type="number" min={1} max={500} value={targetCount} onChange={(e) => setTargetCount(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" /></label>
              <label className="space-y-1"><span className="text-[11px] text-[#5C6E68]">Difficulty Focus</span><select value={targetDiff} onChange={(e) => setTargetDiff(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white"><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="mixed">Mixed</option></select></label>
              <label className="space-y-1"><span className="text-[11px] text-[#5C6E68]">Due Date</span><input type="date" value={targetDue} onChange={(e) => setTargetDue(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" /></label>
              <label className="flex items-center gap-2 pt-5"><input type="checkbox" checked={assignGoal} onChange={(e) => setAssignGoal(e.target.checked)} /> <span className="text-[12px]">Send to Student Goals</span></label>
              <input placeholder="Faculty guidance / comment for student…" value={targetComment} onChange={(e) => setTargetComment(e.target.value)} className="sm:col-span-3 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white" />
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0F6B5B] text-white font-medium">Assign Target</button>
            </form>
          )}

          <div className="bg-white border border-[#DDD6C8] rounded-xl overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead className="bg-[#FAF8F4] border-b border-[#DDD6C8] text-left text-[#5C6E68]">
                <tr>
                  <th className="py-2.5 px-4">DSA Topic</th>
                  <th className="py-2.5 px-3">Solved</th>
                  <th className="py-2.5 px-3">Target</th>
                  <th className="py-2.5 px-3">Remaining</th>
                  <th className="py-2.5 px-3">Progress</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.skill_gaps.map((sg) => (
                  <tr key={sg.topic_name} className="border-b border-[#EFEAE0] last:border-b-0">
                    <td className="py-2.5 px-4 font-medium text-[#122620]">
                      {sg.topic_name}
                      {sg.comment && <p className="text-[11px] text-[#6B7B75] font-normal">{sg.comment}</p>}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{sg.problems_solved}</td>
                    <td className="py-2.5 px-3 text-[#5C6E68]">{sg.target_count ?? "—"}</td>
                    <td className="py-2.5 px-3 text-[#5C6E68]">{sg.remaining_target ?? "—"}</td>
                    <td className="py-2.5 px-3 w-28">
                      {sg.progress_pct !== null ? (
                        <div className="flex items-center gap-1.5">
                          <div className="flex-1 h-1.5 rounded-full bg-[#EFEAE0] overflow-hidden">
                            <div className="h-full bg-[#0F6B5B]" style={{ width: `${sg.progress_pct}%` }} />
                          </div>
                          <span className="text-[11px] text-[#5C6E68]">{sg.progress_pct}%</span>
                        </div>
                      ) : "—"}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${
                        sg.gap_level === "on_track" || sg.gap_level === "strong"
                          ? "bg-[#E3F4ED] text-[#0B5D40] border-[#B7DEC9]"
                          : sg.gap_level === "moderate"
                          ? "bg-[#FDF2DF] text-[#8A4F07] border-[#EBD0A2]"
                          : "bg-[#FBEAEA] text-[#962626] border-[#E8C5C5]"
                      }`}>
                        {sg.gap_label}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        onClick={() => {
                          setTargetTopic(sg);
                          setTargetCount(sg.target_count ?? Math.max(sg.problems_solved + 5, 10));
                          setTargetComment(sg.comment || "");
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DDD6C8] bg-white hover:border-[#0F6B5B] text-[11.5px] font-medium text-[#0F6B5B]"
                      >
                        <Target className="w-3 h-3" /> Set Target
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── FEATURE 2: CODING CONSISTENCY ANALYZER ───────────────────── */}
      {tab === "consistency" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-4 rounded-xl bg-white border border-[#DDD6C8]"><p className="text-[11.5px] text-[#5C6E68]">Current Streak</p><p className="text-[22px] font-bold text-[#0F6B5B]">{data.consistency.current_streak ?? "N/A"} days</p></div>
            <div className="p-4 rounded-xl bg-white border border-[#DDD6C8]"><p className="text-[11.5px] text-[#5C6E68]">Longest Recorded Streak</p><p className="text-[22px] font-bold text-[#122620]">{data.consistency.longest_streak ?? "N/A"} days</p></div>
            <div className="p-4 rounded-xl bg-white border border-[#DDD6C8]"><p className="text-[11.5px] text-[#5C6E68]">Total Active Days</p><p className="text-[22px] font-bold text-[#1C8A43]">{data.consistency.active_days ?? "N/A"}</p></div>
          </div>

          <div className="bg-white border border-[#DDD6C8] rounded-xl p-5 space-y-3">
            <h3 className="text-[14.5px] font-semibold text-[#122620]">GitHub-Style Coding Activity Heatmap (Last 180 Days)</h3>
            {data.consistency.has_calendar_data ? (
              <div className="flex flex-wrap gap-1">
                {data.consistency.daily_activity.map((d) => (
                  <div
                    key={d.date}
                    title={`${d.date}: ${d.count} submission(s)`}
                    className="w-3 h-3 rounded-[2px]"
                    style={{ background: heatColor(d.count) }}
                  />
                ))}
              </div>
            ) : (
              <p className="py-6 text-[12.5px] text-[#6B7B75]">Daily calendar data is unavailable for this snapshot. Inactivity is not assumed.</p>
            )}
          </div>

          {data.consistency.has_calendar_data && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-[#DDD6C8] rounded-xl p-5">
                <h4 className="text-[13.5px] font-semibold text-[#122620] mb-3">Weekly Activity (Last 8 Weeks)</h4>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.consistency.weekly_activity}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                      <XAxis dataKey="week" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="submissions" fill="#0F6B5B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="bg-white border border-[#DDD6C8] rounded-xl p-5">
                <h4 className="text-[13.5px] font-semibold text-[#122620] mb-3">Monthly Activity</h4>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.consistency.monthly_activity}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="submissions" fill="#1C8A43" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white border border-[#DDD6C8] rounded-xl p-5 space-y-2">
            <h4 className="text-[13.5px] font-semibold text-[#122620]">Consistency Insights</h4>
            {data.consistency.insights.map((ins, i) => (
              <p key={i} className="text-[12.5px] text-[#3E524C]">• {ins}</p>
            ))}
          </div>
        </div>
      )}

      {/* ── FEATURE 3: DIFFICULTY PROGRESSION TRACKER ────────────────── */}
      {tab === "difficulty" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              { label: "Easy", count: data.difficulty_progression.easy_solved, pct: data.difficulty_progression.easy_pct, color: "#1C8A43", delta: data.difficulty_progression.deltas?.easy },
              { label: "Medium", count: data.difficulty_progression.medium_solved, pct: data.difficulty_progression.medium_pct, color: "#B4690E", delta: data.difficulty_progression.deltas?.medium },
              { label: "Hard", count: data.difficulty_progression.hard_solved, pct: data.difficulty_progression.hard_pct, color: "#B43434", delta: data.difficulty_progression.deltas?.hard },
            ].map((d) => (
              <div key={d.label} className="p-4 rounded-xl bg-white border border-[#DDD6C8] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold text-[#122620]">{d.label}</span>
                  {d.delta !== undefined && d.delta !== 0 && (
                    <span className="text-[11px] font-semibold text-[#0F6B5B]">{d.delta > 0 ? `+${d.delta}` : d.delta}</span>
                  )}
                </div>
                <p className="text-[24px] font-bold" style={{ color: d.color }}>{d.count} <span className="text-[12px] text-[#6B7B75] font-normal">({d.pct}%)</span></p>
                <div className="h-2 rounded-full bg-[#EFEAE0] overflow-hidden">
                  <div className="h-full" style={{ width: `${d.pct}%`, background: d.color }} />
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-[#DDD6C8] rounded-xl p-5">
            <h3 className="text-[14.5px] font-semibold text-[#122620] mb-3">Snapshot Progression (Easy / Medium / Hard)</h3>
            {data.difficulty_progression.timeline.length >= 2 ? (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.difficulty_progression.timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="easy" stroke="#1C8A43" strokeWidth={2} name="Easy" />
                    <Line type="monotone" dataKey="medium" stroke="#B4690E" strokeWidth={2} name="Medium" />
                    <Line type="monotone" dataKey="hard" stroke="#B43434" strokeWidth={2} name="Hard" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-8 text-center text-[12.5px] text-[#6B7B75]">Only {data.difficulty_progression.timeline.length} snapshot recorded so far. Sync again later to see real historical deltas (past values are never fabricated).</p>
            )}
            <div className="mt-4 pt-3 border-t border-[#EFEAE0] space-y-1.5">
              {data.difficulty_progression.notes.map((n, i) => <p key={i} className="text-[12.5px] text-[#3E524C]">• {n}</p>)}
            </div>
          </div>
        </div>
      )}

      {/* ── FEATURE 4: CODING GROWTH TIMELINE ────────────────────────── */}
      {tab === "timeline" && (
        <div className="space-y-5">
          <div className="bg-white border border-[#DDD6C8] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] font-semibold text-[#122620]">Coding Growth Timeline</h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {["7d", "30d", "90d", "180d", "365d", "custom"].map((r) => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium border ${
                      range === r ? "bg-[#122620] text-[#F4F1EA] border-[#122620]" : "bg-[#FAF8F4] text-[#3E524C] border-[#DDD6C8]"
                    }`}
                  >
                    {r === "custom" ? "Custom" : r.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {range === "custom" && (
              <div className="flex flex-wrap gap-2 text-[12px]">
                <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="px-2.5 py-1 rounded border border-[#DDD6C8]" />
                <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="px-2.5 py-1 rounded border border-[#DDD6C8]" />
              </div>
            )}

            {timeline?.comparison && (
              <div className="p-3 rounded-lg bg-[#E3F2EE] border border-[#C5E0D9] flex flex-wrap items-center gap-4 text-[12.5px] text-[#0B5D40]">
                <span className="inline-flex items-center gap-1.5 font-semibold"><TrendingUp className="w-4 h-4" /> Recorded Growth:</span>
                <span>Total: <strong>{timeline.comparison.total_delta >= 0 ? `+${timeline.comparison.total_delta}` : timeline.comparison.total_delta}</strong></span>
                <span>Easy: <strong>{timeline.comparison.easy_delta >= 0 ? `+${timeline.comparison.easy_delta}` : timeline.comparison.easy_delta}</strong></span>
                <span>Medium: <strong>{timeline.comparison.medium_delta >= 0 ? `+${timeline.comparison.medium_delta}` : timeline.comparison.medium_delta}</strong></span>
                <span>Hard: <strong>{timeline.comparison.hard_delta >= 0 ? `+${timeline.comparison.hard_delta}` : timeline.comparison.hard_delta}</strong></span>
              </div>
            )}

            {timeline && timeline.daily_submissions.length > 0 ? (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={timeline.daily_submissions}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="submissions" fill="#0F6B5B" radius={[3, 3, 0, 0]} name="Daily Submissions" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-8 text-center text-[12.5px] text-[#6B7B75]">{timeline?.note || "No recorded daily activity inside the selected range."}</p>
            )}
          </div>

          {data.contest_history.length > 0 && (
            <div className="bg-white border border-[#DDD6C8] rounded-xl p-5">
              <h4 className="text-[14px] font-semibold text-[#122620] mb-3">Contest Rating History ({data.contest_history.length} attended)</h4>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.contest_history}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D6" />
                    <XAxis dataKey="title" tick={{ fontSize: 9 }} />
                    <YAxis tick={{ fontSize: 10 }} domain={["auto", "auto"]} />
                    <Tooltip />
                    <Line type="monotone" dataKey="rating" stroke="#122620" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── FEATURE 5: PLACEMENT READINESS ANALYZER ──────────────────── */}
      {tab === "readiness" && (
        <div className="bg-white border border-[#DDD6C8] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[#122620]">Placement Readiness — Coding Preparation</h3>
              <p className="text-[11.5px] text-[#8A4F07] font-medium mt-0.5">{data.placement_readiness.assessment_label}</p>
            </div>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white text-[12.5px] font-medium"
            >
              {data.placement_readiness.available_roles.map((r) => (
                <option key={r.key} value={r.key}>{r.label}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3]">
              <p className="text-[11px] text-[#5C6E68]">Preparation Score</p>
              <p className="text-[26px] font-bold text-[#0F6B5B]">{data.placement_readiness.overall_pct}%</p>
              <p className="text-[11.5px] font-medium text-[#122620] mt-0.5">{data.placement_readiness.preparation_status}</p>
            </div>
            <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] space-y-1 text-[12px]">
              <p className="font-semibold text-[#122620]">Benchmarks</p>
              <p>Total: {data.placement_readiness.benchmarks.total.current} / {data.placement_readiness.benchmarks.total.target}</p>
              <p>Medium: {data.placement_readiness.benchmarks.medium.current} / {data.placement_readiness.benchmarks.medium.target}</p>
              <p>Hard: {data.placement_readiness.benchmarks.hard.current} / {data.placement_readiness.benchmarks.hard.target}</p>
              <p>Streak: {data.placement_readiness.benchmarks.streak.current}d / {data.placement_readiness.benchmarks.streak.target}d</p>
            </div>
            <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] space-y-1 text-[12px]">
              <p className="font-semibold text-[#122620]">Recommended Next Steps</p>
              {data.placement_readiness.next_steps.map((ns, i) => <p key={i} className="text-[#3E524C]">• {ns}</p>)}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-[12px]">
            {data.placement_readiness.topic_checks.map((tc) => (
              <div key={tc.topic} className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3] space-y-1.5">
                <div className="flex justify-between">
                  <span className="font-medium text-[#122620]">{tc.topic}</span>
                  <span className="text-[#5C6E68]">{tc.current}/{tc.target}</span>
                </div>
                <div className="h-1.5 rounded-full bg-[#E5DFD3] overflow-hidden">
                  <div
                    className="h-full"
                    style={{
                      width: `${tc.progress_pct}%`,
                      background: tc.status === "met" ? "#1C8A43" : tc.status === "developing" ? "#B4690E" : "#B43434",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── FEATURE 6: PERSONALIZED DSA RECOMMENDATIONS ──────────────── */}
      {tab === "recommendations" && (
        <div className="bg-white border border-[#DDD6C8] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-[15px] font-semibold text-[#122620]">Personalized DSA Recommendations</h3>
            <p className="text-[12px] text-[#5C6E68]">
              Explainable suggestions grounded in recorded topic counts and target role benchmarks. Accepting assigns a linked goal directly to the student.
            </p>
          </div>
          {data.recommendations.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-[#6B7B75]">No recommendations generated yet. Sync LeetCode stats first.</p>
          ) : (
            <div className="space-y-3">
              {data.recommendations.map((rec) => (
                <div key={rec.id} className="p-4 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] space-y-2.5 text-[12.5px]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-[14px] text-[#122620]">{rec.topic_name}</p>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] uppercase font-bold border ${
                          rec.priority === "high"
                            ? "bg-[#FBEAEA] text-[#962626] border-[#E8C5C5]"
                            : rec.priority === "medium"
                            ? "bg-[#FDF2DF] text-[#8A4F07] border-[#EBD0A2]"
                            : "bg-[#E3F2EE] text-[#0F6B5B] border-[#B7DEC9]"
                        }`}>
                          {rec.priority} priority
                        </span>
                        <span className="text-[11px] capitalize text-[#5C6E68]">{rec.suggested_difficulty}</span>
                      </div>
                      <p className="text-[#3E524C] mt-1">{rec.reason}</p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full uppercase text-[10.5px] font-semibold bg-white border border-[#DDD6C8] text-[#122620]">
                      {rec.status}
                    </span>
                  </div>

                  {rec.status === "pending" && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={recTargets[rec.id] ?? rec.suggested_target}
                        onChange={(e) => setRecTargets((p) => ({ ...p, [rec.id]: Number(e.target.value) }))}
                        className="w-24 px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-white text-[12px]"
                        title="Suggested target count"
                      />
                      <input
                        placeholder="Optional faculty comment / rejection reason…"
                        value={recNotes[rec.id] || ""}
                        onChange={(e) => setRecNotes((p) => ({ ...p, [rec.id]: e.target.value }))}
                        className="flex-1 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white text-[12px]"
                      />
                      <button onClick={() => handleRecAction(rec.id, "accept")} className="px-3 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12px] font-medium whitespace-nowrap">
                        Accept &amp; Assign Goal
                      </button>
                      <button onClick={() => handleRecAction(rec.id, "reject")} className="px-3 py-1.5 rounded-lg border border-[#EBC2C2] bg-white text-[#962626] text-[12px]">
                        Reject
                      </button>
                    </div>
                  )}

                  {rec.status === "accepted" && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11.5px] text-[#0B5D40] font-medium">
                        {rec.faculty_note || `Assigned target: ${rec.suggested_target} problems`}
                      </span>
                      <button onClick={() => handleRecAction(rec.id, "complete")} className="px-3 py-1 rounded-lg bg-[#1C8A43] text-white text-[11.5px] font-medium">
                        Mark Completed
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
