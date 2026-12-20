import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Plus,
  Send,
  Target,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  studentApi,
  type StudentGoalItem,
  type StudentMentorshipData,
} from "../services/studentApi";

export function StudentMentorshipGoals() {
  const [section, setSection] = useState<"mentorship" | "goals">("mentorship");
  const [mentorship, setMentorship] = useState<StudentMentorshipData>({ mentors: [], sessions: [] });
  const [goals, setGoals] = useState<StudentGoalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Create Goal state
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("skill");
  const [targetDate, setTargetDate] = useState("");
  const [description, setDescription] = useState("");
  const [milestonesText, setMilestonesText] = useState("");

  // Per-goal inline drafts
  const [evidenceDraft, setEvidenceDraft] = useState<Record<string, string>>({});
  const [milestoneDraft, setMilestoneDraft] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const [m, g] = await Promise.all([
        studentApi.getMyMentorship(),
        studentApi.getMyGoals(),
      ]);
      setMentorship(m);
      setGoals(g);
    } catch {
      setBanner({ type: "error", text: "Unable to load mentorship & goals data." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const milestones = milestonesText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      await studentApi.createGoal({
        title: title.trim(),
        category,
        description: description.trim() || undefined,
        target_date: targetDate ? new Date(targetDate).toISOString() : undefined,
        milestones,
      });
      setTitle("");
      setDescription("");
      setTargetDate("");
      setMilestonesText("");
      setShowCreate(false);
      await load();
      setBanner({ type: "success", text: "Goal created and visible to your faculty mentor." });
    } catch {
      setBanner({ type: "error", text: "Could not create goal." });
    }
  };

  const handleSubmitEvidence = async (goal: StudentGoalItem) => {
    const ev = (evidenceDraft[goal.id] ?? goal.evidence_text ?? "").trim();
    if (!ev) {
      setBanner({ type: "error", text: "Please enter evidence (e.g., GitHub link, summary, or certificate ID) before submitting for review." });
      return;
    }
    try {
      await studentApi.updateGoal(goal.id, {
        evidence_text: ev,
        status: "awaiting_review",
      });
      await load();
      setBanner({ type: "success", text: "Evidence submitted! Your goal is now awaiting faculty review." });
    } catch {
      setBanner({ type: "error", text: "Could not submit evidence." });
    }
  };

  const handleActionStatus = async (actionId: string, status: "pending" | "in_progress" | "completed") => {
    try {
      await studentApi.updateMentorshipAction(actionId, status);
      await load();
      setBanner({ type: "success", text: "Action item status updated for your mentor." });
    } catch {
      setBanner({ type: "error", text: "Could not update action item." });
    }
  };

  const openActions = mentorship.sessions
    .flatMap((s) => s.actions)
    .filter((a) => a.status !== "completed").length;
  const awaitingCount = goals.filter((g) => g.status === "awaiting_review").length;
  const completedGoals = goals.filter((g) => g.status === "completed").length;

  const badgeTone = (status: string) => {
    if (status === "completed") return "bg-[#E3F4ED] text-[#0B5D40] border-[#B7DEC9]";
    if (status === "awaiting_review") return "bg-[#FDF2DF] text-[#8A4F07] border-[#EBD0A2]";
    if (status === "needs_revision" || status === "delayed") return "bg-[#FBEAEA] text-[#962626] border-[#E8C5C5]";
    return "bg-[#E3F2EE] text-[#0F6B5B] border-[#B7DEC9]";
  };

  if (loading) {
    return (
      <div className="bg-white border border-[#DDD6C8] rounded-xl p-10 text-center text-[13px] text-[#5C6E68]">
        Loading mentorship &amp; goals…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {banner && (
        <div
          className={`flex items-start justify-between gap-3 px-4 py-3 rounded-lg text-[13px] border ${
            banner.type === "success"
              ? "bg-[#E3F4ED] border-[#B7DEC9] text-[#0B5D40]"
              : "bg-[#FBEAEA] border-[#EBC2C2] text-[#962626]"
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {banner.text}
          </span>
          <button onClick={() => setBanner(null)} aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Assigned Mentors", value: mentorship.mentors.length, tone: "text-[#122620]" },
          { label: "Open Action Items", value: openActions, tone: "text-[#B4690E]" },
          { label: "Active Goals", value: goals.length - completedGoals, tone: "text-[#0F6B5B]" },
          { label: "Awaiting Review", value: awaitingCount, tone: "text-[#1C8A43]" },
        ].map((k) => (
          <div key={k.label} className="p-3.5 rounded-xl bg-white border border-[#DDD6C8]">
            <p className="text-[11.5px] text-[#5C6E68]">{k.label}</p>
            <p className={`text-[22px] font-bold mt-0.5 ${k.tone}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Section Switcher */}
      <div className="flex items-center gap-2 border-b border-[#DDD6C8] pb-3">
        <button
          onClick={() => setSection("mentorship")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-medium transition-colors ${
            section === "mentorship"
              ? "bg-[#122620] text-[#F4F1EA]"
              : "bg-white border border-[#DDD6C8] text-[#3E524C] hover:border-[#0F6B5B]"
          }`}
        >
          <Users className="w-4 h-4" />
          My Mentorship ({mentorship.sessions.length})
        </button>
        <button
          onClick={() => setSection("goals")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-medium transition-colors ${
            section === "goals"
              ? "bg-[#122620] text-[#F4F1EA]"
              : "bg-white border border-[#DDD6C8] text-[#3E524C] hover:border-[#0F6B5B]"
          }`}
        >
          <Target className="w-4 h-4" />
          My Goals &amp; Milestones ({goals.length})
        </button>
      </div>

      {/* ── MENTORSHIP TAB ───────────────────────────────────────────── */}
      {section === "mentorship" && (
        <div className="space-y-4">
          {mentorship.mentors.length > 0 && (
            <div className="bg-white border border-[#DDD6C8] rounded-xl p-4">
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#5C6E68] mb-2.5">
                Your Assigned Faculty Mentor(s)
              </p>
              <div className="flex flex-wrap gap-3">
                {mentorship.mentors.map((mt) => (
                  <div key={mt.id} className="px-3.5 py-2.5 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3] text-[12.5px]">
                    <p className="font-semibold text-[#122620]">{mt.name}</p>
                    <p className="text-[11.5px] text-[#5C6E68]">
                      {mt.department || "Faculty"}{mt.email ? ` · ${mt.email}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-[#DDD6C8] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EFEAE0]">
              <h3 className="text-[15px] font-semibold text-[#122620]">Mentorship Sessions &amp; Action Items</h3>
              <p className="text-[12.5px] text-[#5C6E68]">
                View scheduled sessions, shared summaries, and update your action items directly.
              </p>
            </div>
            <div className="p-5 space-y-4">
              {mentorship.sessions.length === 0 ? (
                <div className="text-center py-10 text-[13px] text-[#6B7B75]">
                  No mentorship sessions scheduled yet. Your assigned faculty mentor can schedule sessions with you here.
                </div>
              ) : (
                mentorship.sessions.map((s) => (
                  <div key={s.id} className="p-4 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] space-y-3 text-[12.5px]">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[13.5px] text-[#122620]">{s.agenda}</p>
                        <p className="text-[12px] text-[#5C6E68] mt-0.5 flex flex-wrap items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          {s.scheduled_at ? new Date(s.scheduled_at).toLocaleString() : "TBD"} · Mentor: {s.faculty_name}
                          {s.next_follow_up_at && ` · Follow-up: ${new Date(s.next_follow_up_at).toLocaleDateString()}`}
                        </p>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full border uppercase text-[10.5px] font-semibold ${badgeTone(s.status)}`}>
                        {s.status}
                      </span>
                    </div>

                    {s.summary && (
                      <div className="bg-white px-3 py-2 rounded-lg border border-[#E5DFD3] text-[#274038]">
                        <strong>Mentor Summary:</strong> {s.summary}
                      </div>
                    )}

                    {s.actions.length > 0 && (
                      <div className="bg-white rounded-lg border border-[#E5DFD3] p-3 space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6E68]">
                          Action Items ({s.actions.filter((a) => a.status === "completed").length}/{s.actions.length} completed)
                        </p>
                        {s.actions.map((a) => (
                          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-[#EFEAE0] last:border-b-0">
                            <div>
                              <span className={`font-medium ${a.status === "completed" ? "line-through text-[#6B7B75]" : "text-[#122620]"}`}>
                                {a.action_item}
                              </span>
                              {a.due_date && (
                                <span className="ml-2 text-[11px] text-[#6B7B75]">Due {new Date(a.due_date).toLocaleDateString()}</span>
                              )}
                            </div>
                            <select
                              value={a.status}
                              onChange={(e) => handleActionStatus(a.id, e.target.value as "pending" | "in_progress" | "completed")}
                              className="px-2.5 py-1 rounded-md border border-[#DDD6C8] bg-white text-[11.5px] font-medium text-[#122620]"
                            >
                              <option value="pending">Pending</option>
                              <option value="in_progress">In Progress</option>
                              <option value="completed">Completed</option>
                            </select>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── GOALS TAB ────────────────────────────────────────────────── */}
      {section === "goals" && (
        <div className="bg-white border border-[#DDD6C8] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFEAE0] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[#122620]">My Development Goals</h3>
              <p className="text-[12.5px] text-[#5C6E68]">
                Track milestones, submit evidence for verification, and receive faculty feedback.
              </p>
            </div>
            <button
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12.5px] font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> {showCreate ? "Close" : "New Goal"}
            </button>
          </div>

          <div className="p-5 space-y-4">
            {showCreate && (
              <form onSubmit={handleCreateGoal} className="p-4 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
                <input
                  required
                  placeholder="Goal title (e.g., Master System Design Basics)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white"
                />
                <div className="flex gap-2">
                  <select value={category} onChange={(e) => setCategory(e.target.value)} className="flex-1 px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white">
                    <option value="skill">Skill Building</option>
                    <option value="placement">Placement Prep</option>
                    <option value="academic">Academic</option>
                    <option value="project">Project</option>
                    <option value="certification">Certification</option>
                  </select>
                  <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white" />
                </div>
                <textarea
                  rows={2}
                  placeholder="Description (optional)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white sm:col-span-2"
                />
                <textarea
                  rows={2}
                  placeholder="Milestones (one per line, auto-calculates progress!)"
                  value={milestonesText}
                  onChange={(e) => setMilestonesText(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white sm:col-span-2"
                />
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#122620] text-[#F4F1EA] font-medium w-fit">
                  Create Goal
                </button>
              </form>
            )}

            {goals.length === 0 ? (
              <div className="text-center py-10 text-[13px] text-[#6B7B75]">
                No goals created yet. Add a personal goal or wait for your mentor to assign one.
              </div>
            ) : (
              goals.map((g) => (
                <div key={g.id} className="p-4 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] space-y-3 text-[12.5px]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-[14px] text-[#122620]">{g.title}</p>
                        <span className="px-2 py-0.5 rounded bg-white border border-[#DDD6C8] text-[10.5px] capitalize text-[#5C6E68]">
                          {g.category}
                        </span>
                      </div>
                      {g.target_date && (
                        <p className="text-[11.5px] text-[#6B7B75] mt-0.5">
                          Target Date: {new Date(g.target_date).toLocaleDateString()}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full border uppercase text-[10.5px] font-semibold ${badgeTone(g.status)}`}>
                        {g.status.replace("_", " ")} · {Math.round(g.progress_pct)}%
                      </span>
                      {g.status !== "completed" && (
                        <button
                          onClick={async () => {
                            await studentApi.deleteGoal(g.id);
                            await load();
                          }}
                          className="p-1 text-[#6B7B75] hover:text-[#962626]"
                          aria-label={`Delete ${g.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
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

                  {/* Interactive Milestones */}
                  <div className="bg-white rounded-lg border border-[#E5DFD3] p-3 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6E68]">
                      Milestones ({g.milestones.filter((m) => m.is_completed).length}/{g.milestones.length})
                    </p>
                    {g.milestones.map((m) => (
                      <label key={m.id} className="flex items-center gap-2 text-[12px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={m.is_completed}
                          disabled={g.status === "completed"}
                          onChange={async (e) => {
                            await studentApi.toggleGoalMilestone(g.id, m.id, e.target.checked);
                            await load();
                          }}
                        />
                        <span className={m.is_completed ? "line-through text-[#6B7B75]" : "text-[#122620]"}>
                          {m.title}
                        </span>
                      </label>
                    ))}
                    {g.status !== "completed" && (
                      <div className="flex gap-2 pt-1">
                        <input
                          placeholder="Add a milestone…"
                          value={milestoneDraft[g.id] || ""}
                          onChange={(e) => setMilestoneDraft((p) => ({ ...p, [g.id]: e.target.value }))}
                          className="flex-1 px-2.5 py-1 rounded-md border border-[#DDD6C8] text-[12px]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const txt = (milestoneDraft[g.id] || "").trim();
                            if (!txt) return;
                            await studentApi.addGoalMilestone(g.id, txt);
                            setMilestoneDraft((p) => ({ ...p, [g.id]: "" }));
                            await load();
                          }}
                          className="px-2.5 py-1 rounded-md bg-[#122620] text-[#F4F1EA] text-[11.5px]"
                        >
                          + Add
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Evidence Submission */}
                  {g.status !== "completed" && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        placeholder="Submit proof / evidence (GitHub link, certificate ID, notes)…"
                        value={evidenceDraft[g.id] ?? g.evidence_text ?? ""}
                        onChange={(e) => setEvidenceDraft((p) => ({ ...p, [g.id]: e.target.value }))}
                        className="flex-1 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white text-[12px]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSubmitEvidence(g)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12px] font-medium whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" /> Submit for Review
                      </button>
                    </div>
                  )}

                  {/* Faculty Feedback */}
                  {g.feedback.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6E68]">
                        Faculty Feedback
                      </p>
                      {g.feedback.map((fb) => (
                        <div key={fb.id} className="px-3 py-2 rounded-lg bg-[#E3F2EE] border border-[#C5E0D9] text-[12px] text-[#0B5D40] flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong>{fb.faculty_name}:</strong> {fb.comment}
                          </span>
                          <span className="text-[10.5px]">
                            {fb.verified && <strong className="mr-1.5">✓ Verified</strong>}
                            {fb.created_at ? new Date(fb.created_at).toLocaleDateString() : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
