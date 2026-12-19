import { useState, useEffect, useRef } from "react";
import axios from "axios";
import { getApiUrl } from "../config";
import { AuraLogo } from "./AuraLogo";
import {
  MessageSquare,
  Plus,
  Send,
  Square,
  ShieldCheck,
  ShieldAlert,
  BookOpen,
  Briefcase,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Search,
  GraduationCap,
  Trash2,
  ThumbsUp,
  ThumbsDown,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowUpRight,
} from "lucide-react";

interface SourceCitation {
  record_id: string;
  snippet: string;
}

interface StudentItem {
  id: string;
  name: string;
  department: string;
  year?: number;
  gpa: number;
  attendance_pct?: number;
  skills?: string[];
  coding_rating?: number;
}

interface CompanyItem {
  id: string;
  name: string;
  target_role?: string;
  min_gpa: number;
  min_attendance?: number;
  required_skills: string[];
  package_lpa?: number;
}

interface GapCourse {
  course_code: string;
  title: string;
  targeted_skills?: string[];
  duration_weeks: number;
  syllabus_summary?: string;
}

interface MatchResult {
  student_id: string;
  student_name: string;
  student_gpa: number;
  student_attendance: number;
  company_id: string;
  company_name: string;
  target_role: string;
  package_lpa: number;
  normalized_gpa: number;
  skills_match_pct: number;
  eligibility_score: number;
  is_eligible: boolean;
  meets_gpa_cutoff: boolean;
  meets_attendance_cutoff: boolean;
  matched_skills: string[];
  missing_skills: string[];
  gap_courses: GapCourse[];
}

interface AgentTraceStep {
  agent: string;
  status: string;
  detail: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: SourceCitation[];
  confidence?: number;
  blocked?: boolean;
  intent?: string;
  latency_ms?: number;
  agent_trace?: AgentTraceStep[];
  feedback?: "up" | "down" | null;
  timestamp: string;
}

interface ChatThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

const STORAGE_KEY = "aura_campus_chat_threads_v1";

const STARTER_PROMPTS = [
  {
    title: "Attendance Policy",
    prompt: "What is the minimum attendance required for semester exams?",
  },
  {
    title: "Company Criteria",
    prompt: "What are Google's placement criteria and required skills?",
  },
  {
    title: "Skill Gap Courses",
    prompt: "Which course covers Docker and containerization?",
  },
  {
    title: "Student Eligibility",
    prompt: "Is STU001 eligible for Google?",
  },
];

function createEmptyThread(): ChatThread {
  return {
    id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: "New conversation",
    updatedAt: new Date().toISOString(),
    messages: [],
  };
}

function loadThreads(): ChatThread[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [createEmptyThread()];
}

function renderInline(line: string, keyPrefix: string) {
  // Pure-React safe inline markdown: **bold**, `code`, *italic* (won't mangle math like * 0.4 * or snake_case)
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|(?<![\w])\*[^\s*][^*]*?[^\s*]\*(?![\w])|(?<![\w])_[^\s_][^_]*?[^\s_]_(?![\w]))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={`${keyPrefix}-b-${i++}`} className="font-semibold text-[#122620]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${i++}`}
          className="mono text-[12.5px] px-1.5 py-0.5 rounded bg-[#F1ECE3] text-[#0F6B5B]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (
      (token.startsWith("*") && token.endsWith("*")) ||
      (token.startsWith("_") && token.endsWith("_"))
    ) {
      parts.push(
        <em key={`${keyPrefix}-i-${i++}`} className="italic text-[#5E706A]">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

function renderRichText(text: string) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5">
      {lines.map((line, idx) => {
        if (!line.trim()) {
          return <div key={idx} className="h-1.5" />;
        }
        return <p key={idx} className="leading-[1.7]">{renderInline(line, `l-${idx}`)}</p>;
      })}
    </div>
  );
}

export interface QAPortalProps {
  initialSubTab?: "chat" | "placement" | "catalog";
}

export function QAPortal({ initialSubTab = "chat" }: QAPortalProps = {}) {
  const [subTab, setSubTab] = useState<"chat" | "placement" | "catalog">(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Threads & active conversation
  const [threads, setThreads] = useState<ChatThread[]>(() => loadThreads());
  const [activeThreadId, setActiveThreadId] = useState<string>(() => loadThreads()[0].id);

  // Composer & streaming state
  const [input, setInput] = useState("");
  const [asking, setAsking] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [streamedText, setStreamedText] = useState("");
  const streamTimerRef = useRef<number | null>(null);
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Placement & Catalog state
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [companies, setCompanies] = useState<CompanyItem[]>([]);
  const [courses, setCourses] = useState<GapCourse[]>([]);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [matching, setMatching] = useState(false);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");

  const activeThread =
    threads.find((t) => t.id === activeThreadId) || threads[0] || createEmptyThread();

  // Persist threads
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(threads.slice(0, 20)));
    } catch {
      // ignore
    }
  }, [threads]);

  // Ensure active thread always exists
  useEffect(() => {
    if (!threads.some((t) => t.id === activeThreadId) && threads.length > 0) {
      setActiveThreadId(threads[0].id);
    }
  }, [threads, activeThreadId]);

  // Scroll ONLY the internal chat container — never jump the outer browser window!
  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: asking ? "auto" : "smooth" });
  }, [activeThread.messages.length, streamedText, asking]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  // Clean up streaming interval on unmount
  useEffect(() => {
    return () => {
      if (streamTimerRef.current) window.clearInterval(streamTimerRef.current);
    };
  }, []);

  // Load placement & catalog datasets
  useEffect(() => {
    const loadData = async () => {
      setDataLoading(true);
      setDataError("");
      try {
        const [sRes, cRes, gRes] = await Promise.all([
          axios.get<StudentItem[]>(getApiUrl("/api/v1/placement/students")),
          axios.get<CompanyItem[]>(getApiUrl("/api/v1/placement/companies")),
          axios.get<GapCourse[]>(getApiUrl("/api/v1/placement/gap-courses")),
        ]);
        setStudents(sRes.data || []);
        setCompanies(cRes.data || []);
        setCourses(gRes.data || []);
        if (sRes.data?.length) setSelectedStudentId((p) => p || sRes.data[0].id);
        if (cRes.data?.length) setSelectedCompanyId((p) => p || cRes.data[0].id);
      } catch {
        setDataError("Unable to load campus placement records right now.");
      } finally {
        setDataLoading(false);
      }
    };
    loadData();
  }, []);

  const stopStreaming = () => {
    if (streamTimerRef.current) {
      window.clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    setStreamingMsgId(null);
    setStreamedText("");
  };

  const handleNewChat = () => {
    stopStreaming();
    const fresh = createEmptyThread();
    setThreads((prev) => [fresh, ...prev]);
    setActiveThreadId(fresh.id);
    setSubTab("chat");
    setInput("");
    setTimeout(() => textareaRef.current?.focus(), 60);
  };

  const handleDeleteThread = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    stopStreaming();
    setThreads((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (next.length === 0) {
        const fresh = createEmptyThread();
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (activeThreadId === id) setActiveThreadId(next[0].id);
      return next;
    });
  };

  const startStreamingReveal = (msgId: string, fullText: string) => {
    stopStreaming();
    setStreamingMsgId(msgId);
    setStreamedText("");
    let idx = 0;
    const step = Math.max(2, Math.ceil(fullText.length / 55));
    streamTimerRef.current = window.setInterval(() => {
      idx += step;
      if (idx >= fullText.length) {
        stopStreaming();
      } else {
        setStreamedText(fullText.slice(0, idx));
      }
    }, 18);
  };

  const handleSend = async (overrideText?: string) => {
    const q = (overrideText ?? input).trim();
    if (!q || asking) return;
    stopStreaming();
    setInput("");
    setSubTab("chat");

    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: q,
      timestamp: nowTime,
    };

    const threadId = activeThread.id;
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              title: t.messages.length === 0 ? q.slice(0, 42) + (q.length > 42 ? "…" : "") : t.title,
              updatedAt: new Date().toISOString(),
              messages: [...t.messages, userMsg],
            }
          : t
      )
    );

    setAsking(true);
    try {
      let payload: any;
      try {
        const res = await axios.post(getApiUrl("/api/v1/qa/chat"), {
          question: q,
          user_id: "campus_portal_user",
        });
        payload = res.data;
      } catch {
        const res = await axios.post(getApiUrl("/api/v1/ask"), {
          question: q,
          user_id: "campus_portal_user",
        });
        payload = res.data;
      }
      const ans: string = payload.answer || "Information not found.";
      const isBlocked =
        payload.decision === "block" ||
        ans.toLowerCase().includes("blocked by aura") ||
        ans.toLowerCase().includes("access restricted for your role");
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: ans,
        sources: payload.sources || [],
        confidence: payload.confidence ?? 0,
        blocked: isBlocked,
        intent: payload.intent,
        latency_ms: payload.latency_ms,
        agent_trace: Array.isArray(payload.agent_trace) ? payload.agent_trace : undefined,
        feedback: null,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadId
            ? { ...t, updatedAt: new Date().toISOString(), messages: [...t.messages, assistantMsg] }
            : t
        )
      );
      if (!isBlocked) {
        startStreamingReveal(assistantMsg.id, ans);
      }
    } catch (err: any) {
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;
      let errText =
        "Unable to reach the campus assistant service right now. Please ensure the backend server is running and try again.";
      if (status === 401) {
        errText = "Your session has expired or you are not signed in. Please sign in again and retry.";
      } else if (status === 403) {
        errText = typeof detail === "string"
          ? `Access denied: ${detail}`
          : "You do not have permission to ask questions with this account.";
      } else if (status) {
        errText = typeof detail === "string"
          ? `Assistant error (${status}): ${detail}`
          : `The campus assistant service returned an error (HTTP ${status}). Please try again.`;
      }
      const errMsg: ChatMessage = {
        id: `e-${Date.now()}`,
        role: "assistant",
        content: errText,
        sources: [],
        confidence: 0,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };
      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadId ? { ...t, messages: [...t.messages, errMsg] } : t
        )
      );
    } finally {
      setAsking(false);
    }
  };

  const setMessageFeedback = (msgId: string, fb: "up" | "down") => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              messages: t.messages.map((m) =>
                m.id === msgId ? { ...m, feedback: m.feedback === fb ? null : fb } : m
              ),
            }
          : t
      )
    );
  };

  const copyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleMatch = async () => {
    if (!selectedStudentId || !selectedCompanyId) return;
    setMatching(true);
    setDataError("");
    try {
      const res = await axios.get<MatchResult>(
        getApiUrl(
          `/api/v1/placement/match?student_id=${encodeURIComponent(
            selectedStudentId
          )}&company_id=${encodeURIComponent(selectedCompanyId)}`
        )
      );
      setMatchResult(res.data);
    } catch {
      setDataError("Failed to evaluate placement match.");
    } finally {
      setMatching(false);
    }
  };

  const filteredCourses = courses.filter((c) => {
    const t = catalogSearch.toLowerCase();
    return (
      !t ||
      c.course_code.toLowerCase().includes(t) ||
      c.title.toLowerCase().includes(t) ||
      (c.targeted_skills || []).some((s) => s.toLowerCase().includes(t))
    );
  });

  return (
    <div
      className="rounded-2xl overflow-hidden flex shadow-sm bg-white"
      style={{
        border: "1px solid var(--border)",
        minHeight: "calc(100vh - 140px)",
        maxHeight: "calc(100vh - 110px)",
      }}
    >
      {/* ── LEFT CHAT RAIL (New Chat · Modes · Recent Threads) ──────────── */}
      {sidebarOpen && (
        <aside
          className="w-[260px] flex-shrink-0 hidden md:flex flex-col"
          style={{
            background: "#FAF8F4",
            borderRight: "1px solid var(--border)",
          }}
        >
          <div className="p-3.5 space-y-2.5">
            <button
              onClick={handleNewChat}
              className="w-full h-10 px-3.5 rounded-lg text-[13px] font-semibold inline-flex items-center gap-2 transition-colors bg-[#122620] text-[#F4F1EA] hover:bg-[#0F6B5B]"
            >
              <Plus className="w-4 h-4" />
              <span>New chat</span>
            </button>

            {/* Quick view switches */}
            <div className="space-y-0.5 pt-1">
              {(
                [
                  { id: "chat", label: "Assistant", icon: MessageSquare },
                  { id: "placement", label: "Placement Match", icon: Briefcase },
                  { id: "catalog", label: "Course Catalog", icon: BookOpen },
                ] as const
              ).map((nav) => {
                const active = subTab === nav.id;
                return (
                  <button
                    key={nav.id}
                    onClick={() => setSubTab(nav.id)}
                    className="w-full px-3 py-2 rounded-lg text-[13px] font-medium flex items-center gap-2.5 transition-colors"
                    style={{
                      background: active ? "#E3F2EE" : "transparent",
                      color: active ? "#0F6B5B" : "#3E524C",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <nav.icon className="w-4 h-4 flex-shrink-0" />
                    <span>{nav.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="px-4 pt-3 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.08em]"
            style={{ color: "var(--text-muted)", borderTop: "1px solid var(--border)" }}
          >
            Recent chats
          </div>

          <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-0.5">
            {threads.map((t) => {
              const active = subTab === "chat" && t.id === activeThread.id;
              return (
                <div
                  key={t.id}
                  onClick={() => {
                    stopStreaming();
                    setActiveThreadId(t.id);
                    setSubTab("chat");
                  }}
                  className="group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg cursor-pointer transition-colors"
                  style={{
                    background: active ? "#ECE7DC" : "transparent",
                    color: active ? "#122620" : "#3E524C",
                  }}
                >
                  <span className="text-[12.5px] truncate font-medium">{t.title}</span>
                  <button
                    onClick={(e) => handleDeleteThread(t.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[#FBEAEA] hover:text-[#962626] transition-all flex-shrink-0"
                    title="Delete chat"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Subtle bottom safety status */}
          <div
            className="p-3.5 text-[11.5px] flex items-center gap-2"
            style={{ borderTop: "1px solid var(--border)", color: "var(--text-muted)" }}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#0F6B5B] flex-shrink-0" />
            <span>Private &amp; source-cited</span>
          </div>
        </aside>
      )}

      {/* ── MAIN WORKSPACE COLUMN ───────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-white">
        {/* Top Slim Header */}
        <div
          className="h-14 px-4 sm:px-6 flex items-center justify-between gap-3 flex-shrink-0"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              className="hidden md:inline-flex p-1.5 rounded-lg hover:bg-[#ECE7DC] transition-colors"
              style={{ color: "var(--text-secondary)" }}
              title={sidebarOpen ? "Collapse sidebar" : "Open sidebar"}
            >
              {sidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>

            <h2 className="text-[14px] font-semibold text-[#122620] truncate">
              {subTab === "chat"
                ? activeThread.title
                : subTab === "placement"
                ? "Placement Match"
                : "Course Catalog"}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Mobile compact tab switcher */}
            <div className="flex md:hidden items-center gap-1 bg-[#F4F1EA] p-0.5 rounded-lg">
              {(["chat", "placement", "catalog"] as const).map((id) => (
                <button
                  key={id}
                  onClick={() => setSubTab(id)}
                  className="px-2 py-1 rounded text-[11px] font-semibold capitalize"
                  style={{
                    background: subTab === id ? "#122620" : "transparent",
                    color: subTab === id ? "#F4F1EA" : "#3E524C",
                  }}
                >
                  {id === "placement" ? "Match" : id}
                </button>
              ))}
            </div>

            {subTab === "chat" && (
              <span
                className="hidden sm:inline-flex items-center gap-1.5 text-[11.5px] font-semibold px-2.5 py-1 rounded-full"
                style={{ background: "#E3F2EE", color: "#0F6B5B" }}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#0F6B5B]" />
                Verified assistant
              </span>
            )}
          </div>
        </div>

        {/* ── CHAT VIEW ─────────────────────────────────────────────────── */}
        {subTab === "chat" && (
          <>
            <div ref={chatScrollRef} className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-10 pt-6 pb-8">
              <div className="max-w-3xl mx-auto">
                {activeThread.messages.length === 0 ? (
                  /* Welcome empty state */
                  <div className="py-12 sm:py-16 flex flex-col items-center text-center">
                    <AuraLogo size={46} />
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#122620] mt-5">
                      How can I help on campus today?
                    </h1>
                    <p
                      className="text-[14.5px] mt-2 max-w-md"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Ask about university policies, grading, course syllabi, or check student placement eligibility — grounded strictly in official records.
                    </p>

                    <div className="grid sm:grid-cols-2 gap-3 w-full max-w-2xl mt-9">
                      {STARTER_PROMPTS.map((sp) => (
                        <button
                          key={sp.title}
                          onClick={() => handleSend(sp.prompt)}
                          className="group p-4 rounded-xl text-left transition-all hover:-translate-y-0.5 bg-[#FAF8F4] hover:bg-[#ECE7DC]"
                          style={{ border: "1px solid var(--border)" }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold text-[#122620]">
                              {sp.title}
                            </span>
                            <ArrowUpRight className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 group-hover:text-[#0F6B5B] transition-all" />
                          </div>
                          <p
                            className="text-[12.5px] mt-1 line-clamp-2"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {sp.prompt}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  /* Message stream */
                  <div className="space-y-6 pb-6">
                    {activeThread.messages.map((m) => {
                      const isUser = m.role === "user";
                      const isStreamingThis = streamingMsgId === m.id;
                      const displayContent = isStreamingThis ? streamedText : m.content;
                      const srcOpen = !!expandedSources[m.id];

                      if (isUser) {
                        return (
                          <div key={m.id} className="flex justify-end animate-fade-in">
                            <div
                              className="max-w-[82%] px-4 py-2.5 rounded-2xl rounded-br-sm text-[14px] leading-relaxed"
                              style={{ background: "#122620", color: "#F4F1EA" }}
                            >
                              {m.content}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={m.id} className="flex items-start gap-3.5 animate-fade-in">
                          <div className="mt-0.5 flex-shrink-0">
                            <AuraLogo size={28} />
                          </div>

                          <div className="flex-1 min-w-0 space-y-2.5">
                            {m.blocked ? (
                              <div
                                className="p-4 rounded-xl text-[13.5px] leading-relaxed"
                                style={{
                                  background: "#FBEAEA",
                                  border: "1px solid #EBC2C2",
                                  color: "#7F1D1D",
                                }}
                              >
                                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider mb-1 text-[#962626]">
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                  Request blocked by policy
                                </div>
                                {renderRichText(m.content)}
                              </div>
                            ) : (
                              <div className="text-[14.5px] leading-[1.72] text-[#122620]">
                                {renderRichText(displayContent)}
                                {isStreamingThis && (
                                  <span className="inline-block w-1.5 h-4 ml-1 bg-[#0F6B5B] align-middle animate-pulse" />
                                )}
                              </div>
                            )}

                            {/* Action & citation row */}
                            {!isStreamingThis && (
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                {m.sources && m.sources.length > 0 && (
                                  <button
                                    onClick={() =>
                                      setExpandedSources((prev) => ({
                                        ...prev,
                                        [m.id]: !prev[m.id],
                                      }))
                                    }
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold transition-colors"
                                    style={{
                                      background: "#E3F2EE",
                                      color: "#0F6B5B",
                                    }}
                                  >
                                    <BookOpen className="w-3 h-3" />
                                    {m.sources.length} source{m.sources.length > 1 ? "s" : ""}
                                    {srcOpen ? (
                                      <ChevronUp className="w-3 h-3" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3" />
                                    )}
                                  </button>
                                )}

                                {m.agent_trace && m.agent_trace.length > 0 && (
                                  <button
                                    onClick={() =>
                                      setExpandedTraces((prev) => ({
                                        ...prev,
                                        [m.id]: !prev[m.id],
                                      }))
                                    }
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold transition-colors"
                                    style={{
                                      background: "#F1ECE3",
                                      color: "#3E524C",
                                    }}
                                  >
                                    <span>
                                      Thought process
                                      {typeof m.latency_ms === "number" ? ` · ${m.latency_ms.toFixed(0)}ms` : ""}
                                    </span>
                                    {expandedTraces[m.id] ? (
                                      <ChevronUp className="w-3 h-3" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3" />
                                    )}
                                  </button>
                                )}

                                {typeof m.confidence === "number" && m.confidence > 0 && !m.blocked && (
                                  <span
                                    className="text-[11px] mono px-2 py-0.5 rounded-full"
                                    style={{ background: "#ECE7DC", color: "#5E706A" }}
                                  >
                                    {(m.confidence * 100).toFixed(0)}% match
                                  </span>
                                )}

                                <div className="flex items-center gap-0.5 ml-1">
                                  <button
                                    onClick={() => copyMessage(m.id, m.content)}
                                    className="p-1.5 rounded-md hover:bg-[#ECE7DC] transition-colors"
                                    style={{ color: "var(--text-muted)" }}
                                    title="Copy response"
                                  >
                                    {copiedId === m.id ? (
                                      <Check className="w-3.5 h-3.5 text-[#0F7A54]" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    onClick={() => setMessageFeedback(m.id, "up")}
                                    className="p-1.5 rounded-md hover:bg-[#ECE7DC] transition-colors"
                                    style={{
                                      color: m.feedback === "up" ? "#0F6B5B" : "var(--text-muted)",
                                    }}
                                    title="Helpful"
                                  >
                                    <ThumbsUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => setMessageFeedback(m.id, "down")}
                                    className="p-1.5 rounded-md hover:bg-[#ECE7DC] transition-colors"
                                    style={{
                                      color: m.feedback === "down" ? "#B43434" : "var(--text-muted)",
                                    }}
                                    title="Needs improvement"
                                  >
                                    <ThumbsDown className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Expanded Gemini/Claude-style multi-agent thought trace */}
                            {expandedTraces[m.id] && m.agent_trace && m.agent_trace.length > 0 && (
                              <div
                                className="rounded-xl p-3 space-y-2 pt-2 animate-fade-in"
                                style={{
                                  background: "#FAF8F4",
                                  border: "1px solid var(--border)",
                                }}
                              >
                                {m.agent_trace.map((step, i) => (
                                  <div key={i} className="flex items-start gap-2.5 text-[11.5px]">
                                    <span
                                      className="mt-1 w-1.5 h-1.5 rounded-full flex-shrink-0"
                                      style={{
                                        background:
                                          step.status === "block" || step.status === "rbac_denied"
                                            ? "#962626"
                                            : step.status === "gated"
                                            ? "#B4690E"
                                            : "#0F6B5B",
                                      }}
                                    />
                                    <div className="min-w-0">
                                      <span className="font-semibold text-[#122620]">{step.agent}</span>
                                      <span
                                        className="ml-1.5 mono text-[10px] px-1.5 py-0.5 rounded bg-white"
                                        style={{ color: "var(--text-muted)", border: "1px solid var(--border)" }}
                                      >
                                        {step.status}
                                      </span>
                                      <p className="mt-0.5" style={{ color: "var(--text-secondary)" }}>
                                        {step.detail}
                                      </p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Expanded verbatim sources */}
                            {srcOpen && m.sources && m.sources.length > 0 && (
                              <div className="grid sm:grid-cols-2 gap-2.5 pt-1 animate-fade-in">
                                {m.sources.map((src, idx) => (
                                  <div
                                    key={idx}
                                    className="p-3 rounded-xl text-[12px]"
                                    style={{
                                      background: "#FAF8F4",
                                      border: "1px solid var(--border)",
                                    }}
                                  >
                                    <div className="mono text-[10.5px] font-bold text-[#0F6B5B] mb-1">
                                      {src.record_id}
                                    </div>
                                    <p
                                      className="leading-relaxed"
                                      style={{ color: "var(--text-secondary)" }}
                                    >
                                      {src.snippet}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Thinking indicator */}
                    {asking && (
                      <div className="flex items-start gap-3.5 animate-fade-in">
                        <AuraLogo size={28} />
                        <div className="flex items-center gap-2 pt-1.5">
                          <span className="w-2 h-2 rounded-full bg-[#0F6B5B] animate-bounce" />
                          <span
                            className="w-2 h-2 rounded-full bg-[#0F6B5B] animate-bounce"
                            style={{ animationDelay: "120ms" }}
                          />
                          <span
                            className="w-2 h-2 rounded-full bg-[#0F6B5B] animate-bounce"
                            style={{ animationDelay: "240ms" }}
                          />
                          <span className="text-[12.5px] ml-1.5" style={{ color: "var(--text-muted)" }}>
                            Searching campus records…
                          </span>
                        </div>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Modern Composer */}
            <div className="px-4 sm:px-6 lg:px-10 pb-4 pt-2 flex-shrink-0 bg-white">
              <div className="max-w-3xl mx-auto">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSend();
                  }}
                  className="rounded-2xl p-2.5 pl-4 flex items-end gap-2 transition-shadow focus-within:shadow-md"
                  style={{
                    background: "#FAF8F4",
                    border: "1px solid #CFC7B8",
                  }}
                >
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder="Message AMYPO Campus Assistant…"
                    className="flex-1 bg-transparent resize-none outline-none text-[14px] text-[#122620] placeholder:text-[#7C8B86] py-2 max-h-[140px]"
                  />

                  {streamingMsgId ? (
                    <button
                      type="button"
                      onClick={stopStreaming}
                      className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#122620] text-[#F4F1EA] hover:bg-[#0F6B5B] transition-colors flex-shrink-0"
                      title="Stop"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim() || asking}
                      className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#122620] text-[#F4F1EA] hover:bg-[#0F6B5B] transition-colors disabled:opacity-35 disabled:cursor-not-allowed flex-shrink-0"
                      title="Send"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  )}
                </form>

                <div className="flex items-center justify-between mt-2 px-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  <span>Answers are grounded strictly in local institutional records.</span>
                  <button
                    onClick={() => handleSend("DROP TABLE qa_students; -- test")}
                    disabled={asking}
                    className="hidden sm:inline hover:text-[#962626] transition-colors"
                  >
                    Test safeguard
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ── PLACEMENT MATCH VIEW ──────────────────────────────────────── */}
        {subTab === "placement" && (
          <div className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6">
            {dataError && (
              <div
                className="px-4 py-3 rounded-lg text-[13px] font-medium"
                style={{ background: "#FBEAEA", border: "1px solid #EBC2C2", color: "#962626" }}
              >
                {dataError}
              </div>
            )}

            <div
              className="rounded-xl p-5 grid sm:grid-cols-12 gap-4 items-end"
              style={{ background: "#FAF8F4", border: "1px solid var(--border)" }}
            >
              <div className="sm:col-span-5">
                <label className="block text-[12px] font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
                  Student
                </label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  disabled={dataLoading}
                  className="input-field h-10"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id} — {s.name} ({s.gpa} GPA)
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[12px] font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
                  Company &amp; Role
                </label>
                <select
                  value={selectedCompanyId}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                  disabled={dataLoading}
                  className="input-field h-10"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.target_role} ({c.package_lpa} LPA)
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  onClick={handleMatch}
                  disabled={matching || !selectedStudentId || !selectedCompanyId}
                  className="btn-primary w-full h-10 justify-center"
                >
                  {matching ? "Checking…" : "Evaluate"}
                </button>
              </div>
            </div>

            {matchResult ? (
              <div className="grid lg:grid-cols-12 gap-6">
                <div
                  className="lg:col-span-7 rounded-xl p-6 space-y-6 bg-white"
                  style={{ border: "1px solid var(--border)" }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="text-[11.5px] uppercase tracking-wider font-semibold" style={{ color: "var(--text-muted)" }}>
                        {matchResult.student_id} → {matchResult.company_id}
                      </div>
                      <h2 className="text-xl font-semibold text-[#122620] mt-1">
                        {matchResult.student_name} for {matchResult.company_name}
                      </h2>
                      <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                        {matchResult.target_role} · {matchResult.package_lpa} LPA
                      </p>
                    </div>
                    <span className={`badge ${matchResult.is_eligible ? "badge-allow" : "badge-block"}`}>
                      {matchResult.is_eligible ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <XCircle className="w-3 h-3" />
                      )}
                      {matchResult.is_eligible ? "Eligible" : "Not eligible"}
                    </span>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between text-[12.5px] mb-1.5">
                        <span style={{ color: "var(--text-secondary)" }}>
                          Overall Eligibility (cutoff 60%)
                        </span>
                        <span className="mono font-bold text-[#122620]">
                          {matchResult.eligibility_score}%
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#ECE7DC] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(100, matchResult.eligibility_score)}%`,
                            background: matchResult.is_eligible ? "#0F6B5B" : "#B43434",
                          }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-4 rounded-lg" style={{ background: "#FAF8F4", border: "1px solid var(--border)" }}>
                        <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                          GPA Score (40%)
                        </div>
                        <div className="text-xl font-bold text-[#122620] mt-1">
                          {matchResult.normalized_gpa}%
                        </div>
                        <div className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                          Actual: {matchResult.student_gpa} / 10
                        </div>
                      </div>
                      <div className="p-4 rounded-lg" style={{ background: "#FAF8F4", border: "1px solid var(--border)" }}>
                        <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                          Skills Match (60%)
                        </div>
                        <div className="text-xl font-bold text-[#122620] mt-1">
                          {matchResult.skills_match_pct}%
                        </div>
                        <div className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                          Attendance: {matchResult.student_attendance}%
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <div className="text-[12px] font-bold text-[#0B5D40] mb-2">
                        Matched ({matchResult.matched_skills.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {matchResult.matched_skills.map((s) => (
                          <span key={s} className="badge badge-allow">{s}</span>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-bold text-[#962626] mb-2">
                        Missing ({matchResult.missing_skills.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {matchResult.missing_skills.length > 0 ? (
                          matchResult.missing_skills.map((s) => (
                            <span key={s} className="badge badge-block">{s}</span>
                          ))
                        ) : (
                          <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                            All required skills met
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div
                  className="lg:col-span-5 rounded-xl p-6 space-y-4 bg-white"
                  style={{ border: "1px solid var(--border)" }}
                >
                  <div className="flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-[#0F6B5B]" />
                    <h3 className="text-[15px] font-semibold text-[#122620]">
                      Recommended Courses
                    </h3>
                  </div>
                  {matchResult.gap_courses.length === 0 ? (
                    <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
                      No gap courses required.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {matchResult.gap_courses.map((gc) => (
                        <div
                          key={gc.course_code}
                          className="p-4 rounded-lg"
                          style={{ background: "#FAF8F4", border: "1px solid var(--border)" }}
                        >
                          <div className="flex items-center justify-between">
                            <span className="mono text-[11.5px] font-bold text-[#0F6B5B]">
                              {gc.course_code}
                            </span>
                            <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                              {gc.duration_weeks} wks
                            </span>
                          </div>
                          <div className="text-[13.5px] font-semibold text-[#122620] mt-1">
                            {gc.title}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (() => {
              const selStudent = students.find((s) => s.id === selectedStudentId);
              const selCompany = companies.find((c) => c.id === selectedCompanyId);
              return (
                <div className="space-y-6">
                  {/* Live cohort summary hairline strip — no stock image */}
                  <div
                    className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x rounded-xl bg-white"
                    style={{ border: "1px solid var(--border)", borderColor: "var(--border)" }}
                  >
                    <div className="p-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                        Students
                      </div>
                      <div className="text-2xl font-bold text-[#122620] mt-1">{students.length}</div>
                    </div>
                    <div className="p-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                        Recruiters
                      </div>
                      <div className="text-2xl font-bold text-[#122620] mt-1">{companies.length}</div>
                    </div>
                    <div className="p-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                        Scoring Weight
                      </div>
                      <div className="text-lg font-bold text-[#0F6B5B] mt-1.5">40% GPA · 60% Skills</div>
                    </div>
                    <div className="p-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                        Eligibility Cutoff
                      </div>
                      <div className="text-2xl font-bold text-[#122620] mt-1">60%</div>
                    </div>
                  </div>

                  {/* Live side-by-side preview before running match */}
                  <div className="grid md:grid-cols-2 gap-5">
                    <div className="rounded-xl p-5 bg-[#FAF8F4] space-y-3" style={{ border: "1px solid var(--border)" }}>
                      <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#0F6B5B]">
                        Selected Candidate
                      </div>
                      {selStudent ? (
                        <>
                          <div>
                            <div className="text-[16px] font-semibold text-[#122620]">{selStudent.name}</div>
                            <div className="text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
                              {selStudent.department} · Year {selStudent.year} · GPA <strong className="text-[#122620]">{selStudent.gpa}</strong> · Attendance <strong className="text-[#122620]">{selStudent.attendance_pct}%</strong>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {(selStudent.skills ?? []).slice(0, 8).map((sk) => (
                              <span
                                key={sk}
                                className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white text-[#122620]"
                                style={{ border: "1px solid var(--border)" }}
                              >
                                {sk}
                              </span>
                            ))}
                          </div>
                        </>
                      ) : (
                        <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
                          Choose a student above to inspect profile skills.
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl p-5 bg-[#FAF8F4] space-y-3" style={{ border: "1px solid var(--border)" }}>
                      <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#0F6B5B]">
                        Target Company Role
                      </div>
                      {selCompany ? (
                        <>
                          <div>
                            <div className="text-[16px] font-semibold text-[#122620]">
                              {selCompany.name} — {selCompany.target_role}
                            </div>
                            <div className="text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
                              {selCompany.package_lpa} LPA · Min GPA <strong className="text-[#122620]">{selCompany.min_gpa}</strong> · Min Attendance <strong className="text-[#122620]">{selCompany.min_attendance}%</strong>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {(selCompany.required_skills ?? []).map((sk) => (
                              <span
                                key={sk}
                                className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#E3F2EE] text-[#0F6B5B]"
                              >
                                {sk}
                              </span>
                            ))}
                          </div>
                        </>
                      ) : (
                        <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
                          Choose a company role above to view hiring requirements.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ── COURSE CATALOG VIEW ───────────────────────────────────────── */}
        {subTab === "catalog" && (
          <div className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-5">
            <div className="relative max-w-md">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Search by course code, title, or skill…"
                className="input-field pl-9 h-10"
              />
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCourses.map((c) => (
                <div
                  key={c.course_code}
                  className="rounded-xl p-5 flex flex-col justify-between bg-[#FAF8F4] hover:bg-white transition-colors"
                  style={{ border: "1px solid var(--border)" }}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="mono text-[11.5px] font-bold text-[#0F6B5B]">
                        {c.course_code}
                      </span>
                      <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                        {c.duration_weeks} wks
                      </span>
                    </div>
                    <h3 className="text-[14.5px] font-semibold text-[#122620]">{c.title}</h3>
                    <p
                      className="text-[12.5px] mt-2 leading-relaxed"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {c.syllabus_summary}
                    </p>
                  </div>
                  {c.targeted_skills && c.targeted_skills.length > 0 && (
                    <div
                      className="flex flex-wrap gap-1.5 mt-4 pt-3"
                      style={{ borderTop: "1px solid var(--border)" }}
                    >
                      {c.targeted_skills.map((s) => (
                        <span
                          key={s}
                          className="text-[11px] font-medium px-2 py-0.5 rounded bg-white text-[#122620]"
                          style={{ border: "1px solid var(--border)" }}
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
