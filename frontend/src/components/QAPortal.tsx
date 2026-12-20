import { useState, useEffect, useRef } from "react";
import axios from "axios";
import { getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";
import { useToast } from "./ui/ToastProvider";
import { AuraLogo } from "./AuraLogo";
import {
  MessageSquare,
  Plus,
  Send,
  Square,
  ShieldCheck,
  ShieldAlert,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  CheckCircle2,
  Clock,
  X,
  XCircle,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Search,
  Sparkles,
  GraduationCap,
  Trash2,
  ThumbsUp,
  ThumbsDown,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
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
  is_live_account?: boolean;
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
  difficulty?: string;
  domain?: string;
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
  communication_score?: number | null;
  ats_resume_score?: number | null;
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

const LEGACY_STORAGE_KEY = "aura_campus_chat_threads_v1";

function getStorageKey(accountKey: string): string {
  return `amypo_chat_threads_v1:${accountKey}`;
}

const STUDENT_STARTER_PROMPTS = [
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
    title: "My Account",
    prompt: "Who am I and what can you help me with?",
  },
];

const STAFF_STARTER_PROMPTS = [
  {
    title: "Top Performer",
    prompt: "Find the best student overall across GPA, coding, and attendance.",
  },
  {
    title: "Attendance Risk",
    prompt: "Which students currently have low attendance below 75%?",
  },
  {
    title: "Company Shortlist",
    prompt: "Who is the best student for Google?",
  },
  {
    title: "Cohort Summary",
    prompt: "How many students are enrolled and what is the average GPA?",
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

function loadThreads(storageKey: string): ChatThread[] {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = localStorage.getItem(storageKey);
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
          {renderInline(token.slice(2, -2), `${keyPrefix}-bi-${i}`)}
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
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1.5" />;
        }
        if (trimmed.startsWith("### ")) {
          return (
            <h4 key={idx} className="text-[13.5px] font-semibold text-[#122620] pt-2 pb-0.5 tracking-[-0.01em]">
              {renderInline(trimmed.slice(4), `h3-${idx}`)}
            </h4>
          );
        }
        if (trimmed.startsWith("## ")) {
          return (
            <h3 key={idx} className="text-[14.5px] font-semibold text-[#122620] pt-2 pb-0.5 tracking-[-0.01em]">
              {renderInline(trimmed.slice(3), `h2-${idx}`)}
            </h3>
          );
        }
        if (trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1 leading-[1.65]">
              <span className="text-[#0F6B5B] font-bold mt-[1px]">•</span>
              <span className="flex-1">{renderInline(trimmed.slice(2), `li-${idx}`)}</span>
            </div>
          );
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
  const { operator, token } = useAuth();
  const accountKey = operator?.id || operator?.username || "anonymous";
  const storageKey = getStorageKey(accountKey);
  const displayName = (operator?.full_name || operator?.username || "").trim();
  const firstName = displayName ? displayName.split(/\s+/)[0] : "";
  const isStaffRole =
    operator?.role === "admin" ||
    operator?.role === "faculty" ||
    operator?.role === "placement_officer" ||
    operator?.role === "security_analyst";
  const starterPrompts = isStaffRole ? STAFF_STARTER_PROMPTS : STUDENT_STARTER_PROMPTS;

  const [subTab, setSubTab] = useState<"chat" | "placement" | "catalog">(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Threads & active conversation strictly scoped per authenticated account
  const loadedKeyRef = useRef<string>(storageKey);
  const [threads, setThreads] = useState<ChatThread[]>(() => loadThreads(storageKey));
  const threadsRef = useRef<ChatThread[]>(threads);
  threadsRef.current = threads;
  const { showToast } = useToast();
  const [activeThreadId, setActiveThreadId] = useState<string>(
    () => loadThreads(storageKey)[0].id
  );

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
  const [catalogLevel, setCatalogLevel] = useState("All");
  const [catalogDomain, setCatalogDomain] = useState("All");
  const [catalogSort, setCatalogSort] = useState<"default" | "short" | "long" | "az">("default");
  const [savedOnly, setSavedOnly] = useState(false);
  const [gapOnly, setGapOnly] = useState(false);
  const [activeCourse, setActiveCourse] = useState<GapCourse | null>(null);
  const savedCoursesKey = `amypo_saved_courses_v1:${accountKey}`;
  const [savedCourses, setSavedCourses] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`amypo_saved_courses_v1:${accountKey}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      const raw = localStorage.getItem(savedCoursesKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setSavedCourses(Array.isArray(parsed) ? parsed : []);
    } catch {
      setSavedCourses([]);
    }
  }, [savedCoursesKey]);
  const toggleSaveCourse = (code: string) => {
    setSavedCourses((prev) => {
      const next = prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code];
      try {
        localStorage.setItem(savedCoursesKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [matching, setMatching] = useState(false);
  const [syncingLive, setSyncingLive] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");

  const activeThread =
    threads.find((t) => t.id === activeThreadId) || threads[0] || createEmptyThread();

  // Switch isolated chat store immediately whenever the signed-in account changes
  useEffect(() => {
    if (loadedKeyRef.current === storageKey) return;
    if (streamTimerRef.current) {
      window.clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    setStreamingMsgId(null);
    setStreamedText("");
    setInput("");
    setExpandedSources({});
    setExpandedTraces({});
    const nextThreads = loadThreads(storageKey);
    loadedKeyRef.current = storageKey;
    setThreads(nextThreads);
    setActiveThreadId(nextThreads[0].id);
  }, [storageKey]);

  // Persist threads strictly inside this account's own key
  useEffect(() => {
    if (loadedKeyRef.current !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(threads.slice(0, 20)));
    } catch {
      // ignore
    }
  }, [threads, storageKey]);

  // Sync private server-side chat sessions for cross-device persistence
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    axios
      .get<any[]>(getApiUrl("/api/v1/qa/sessions"), {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        if (cancelled || !Array.isArray(res.data) || res.data.length === 0) return;
        setThreads((prev) => {
          const byId = new Map<string, ChatThread>();
          for (const t of prev) byId.set(t.id, t);
          for (const s of res.data) {
            if (!byId.has(s.id)) {
              byId.set(s.id, {
                id: s.id,
                title: s.title || "Chat",
                updatedAt: s.updated_at || new Date().toISOString(),
                messages: [],
              });
            }
          }
          return Array.from(byId.values())
            .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
            .slice(0, 30);
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, storageKey]);

  // Lazy-load messages when user switches to a server-synced session that has empty local messages
  useEffect(() => {
    if (!token || !activeThreadId || activeThreadId.startsWith("t-")) return;
    const current = threadsRef.current.find((t) => t.id === activeThreadId);
    if (current && current.messages.length > 0) return;
    let cancelled = false;
    axios
      .get(getApiUrl(`/api/v1/qa/sessions/${encodeURIComponent(activeThreadId)}`), {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        if (cancelled || !Array.isArray(res.data?.messages) || res.data.messages.length === 0) return;
        const mapped: ChatMessage[] = res.data.messages.map((m: any) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          sources: m.sources || [],
          confidence: m.confidence ?? undefined,
          blocked: Boolean(m.blocked),
          intent: m.intent || undefined,
          latency_ms: m.latency_ms ?? undefined,
          agent_trace: Array.isArray(m.agent_trace) ? m.agent_trace : undefined,
          feedback: m.feedback || null,
          timestamp: m.created_at
            ? new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
            : "",
        }));
        setThreads((prev) =>
          prev.map((t) => (t.id === activeThreadId ? { ...t, title: res.data.title || t.title, messages: mapped } : t))
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, activeThreadId]);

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
    if (token && id && !id.startsWith("t-")) {
      axios
        .delete(getApiUrl(`/api/v1/qa/sessions/${encodeURIComponent(id)}`), {
          headers: { Authorization: `Bearer ${token}` },
        })
        .catch(() => {});
    }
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
      const currentUserId = operator?.username || operator?.id || "anonymous";
      const recentHistory = activeThread.messages
        .slice(-10)
        .map((m) => ({
          role: m.role,
          content: m.content.slice(0, 1200),
          intent: m.intent || "",
          blocked: Boolean(m.blocked),
          trace_detail: m.agent_trace?.find((t) => t.status === "block" || t.status === "rbac_denied")?.detail
            || m.agent_trace?.[0]?.detail
            || "",
        }));

      // Prefer real-time SSE token streaming (TTFT < 0.5s on RTX 3050 + server-side persistence)
      let streamedOk = false;
      try {
        const sseResp = await fetch(getApiUrl("/api/v1/qa/chat/stream"), {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            question: q,
            user_id: currentUserId,
            history: recentHistory,
            session_id: threadId.startsWith("t-") ? null : threadId,
          }),
        });
        if (sseResp.ok && sseResp.body) {
          streamedOk = true;
          const reader = sseResp.body.getReader();
          const decoder = new TextDecoder();
          let buf = "";
          const assistantMsgId = `a-${Date.now()}`;
          let liveMeta: any = {};
          let accText = "";
          let createdMsg = false;

          const upsertAssistant = (content: string, extra?: Partial<ChatMessage>) => {
            const ansLow = content.toLowerCase();
            const isBlk =
              liveMeta.decision === "block" ||
              Boolean(liveMeta.blocked) ||
              ansLow.includes("blocked by amypo") ||
              ansLow.includes("access restricted for your role");
            if (!createdMsg) {
              createdMsg = true;
              const newMsg: ChatMessage = {
                id: assistantMsgId,
                role: "assistant",
                content,
                sources: liveMeta.sources || [],
                confidence: liveMeta.confidence ?? 0,
                blocked: isBlk,
                intent: liveMeta.intent,
                latency_ms: liveMeta.latency_ms,
                agent_trace: Array.isArray(liveMeta.agent_trace) ? liveMeta.agent_trace : undefined,
                feedback: null,
                timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                ...extra,
              };
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === threadId || (liveMeta.session_id && t.id === liveMeta.session_id)
                    ? { ...t, updatedAt: new Date().toISOString(), messages: [...t.messages, newMsg] }
                    : t
                )
              );
            } else {
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === threadId || (liveMeta.session_id && t.id === liveMeta.session_id)
                    ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === assistantMsgId ? { ...m, content, blocked: isBlk, ...extra } : m
                        ),
                      }
                    : t
                )
              );
            }
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const blocks = buf.split("\n\n");
            buf = blocks.pop() || "";
            for (const blk of blocks) {
              let evName = "message";
              let dataRaw = "";
              for (const line of blk.split("\n")) {
                if (line.startsWith("event:")) evName = line.slice(6).trim();
                else if (line.startsWith("data:")) dataRaw += line.slice(5).trim();
              }
              if (!dataRaw) continue;
              let evData: any;
              try {
                evData = JSON.parse(dataRaw);
              } catch {
                continue;
              }
              if (evName === "meta") {
                liveMeta = evData;
                if (evData.session_id && threadId.startsWith("t-")) {
                  const realSid = evData.session_id;
                  setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, id: realSid } : t)));
                  setActiveThreadId(realSid);
                }
                upsertAssistant("");
              } else if (evName === "token") {
                accText += evData.delta || "";
                upsertAssistant(accText);
              } else if (evName === "done") {
                upsertAssistant(evData.answer || accText, {
                  latency_ms: evData.latency_ms,
                });
              }
            }
          }
        }
      } catch {
        streamedOk = false;
      }

      if (streamedOk) {
        return;
      }

      try {
        const res = await axios.post(
          getApiUrl("/api/v1/qa/chat"),
          {
            question: q,
            user_id: currentUserId,
            history: recentHistory,
          },
          { timeout: 120000 }
        );
        payload = res.data;
      } catch {
        const res = await axios.post(getApiUrl("/api/v1/ask"), {
          question: q,
          user_id: currentUserId,
        });
        payload = res.data;
      }
      const ans: string = payload.answer || "Information not found.";
      const isBlocked =
        payload.decision === "block" ||
        ans.toLowerCase().includes("blocked by amypo") ||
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
    const msgs = activeThread.messages;
    const idx = msgs.findIndex((m) => m.id === msgId);
    const targetMsg = idx >= 0 ? msgs[idx] : null;
    const prevUserMsg = idx > 0 ? [...msgs.slice(0, idx)].reverse().find((m) => m.role === "user") : null;
    const togglingOff = targetMsg?.feedback === fb;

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

    if (!togglingOff && targetMsg && prevUserMsg) {
      axios
        .post(getApiUrl("/api/v1/qa/feedback"), {
          question: prevUserMsg.content.slice(0, 1000),
          answer_snippet: targetMsg.content.slice(0, 2000),
          rating: fb,
          confidence: typeof targetMsg.confidence === "number" ? targetMsg.confidence : undefined,
        })
        .catch(() => {});
    }
  };

  const copyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    showToast("Copied response to clipboard", "info");
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleMatch = async (stuId?: string, cmpId?: string) => {
    const sId = stuId ?? selectedStudentId;
    const cId = cmpId ?? selectedCompanyId;
    if (!sId || !cId) return;
    setMatching(true);
    setDataError("");
    try {
      const res = await axios.get<MatchResult>(
        getApiUrl(
          `/api/v1/placement/match?student_id=${encodeURIComponent(
            sId
          )}&company_id=${encodeURIComponent(cId)}`
        )
      );
      setMatchResult(res.data);
    } catch {
      setDataError("Failed to evaluate placement match.");
    } finally {
      setMatching(false);
    }
  };

  const handleSyncLive = async () => {
    setSyncingLive(true);
    setDataError("");
    try {
      await axios.post(getApiUrl("/api/v1/placement/sync"));
      const [sRes, cRes, crRes] = await Promise.all([
        axios.get<StudentItem[]>(getApiUrl("/api/v1/placement/students?sync=true")),
        axios.get<CompanyItem[]>(getApiUrl("/api/v1/placement/companies")),
        axios.get<GapCourse[]>(getApiUrl("/api/v1/placement/gap-courses")),
      ]);
      setStudents(sRes.data);
      setCompanies(cRes.data);
      setCourses(crRes.data);
      setLastSyncedAt(new Date().toLocaleTimeString());
      const nextS = selectedStudentId || sRes.data[0]?.id || "";
      const nextC = selectedCompanyId || cRes.data[0]?.id || "";
      if (nextS && nextC) {
        await handleMatch(nextS, nextC);
      }
    } catch {
      setDataError("Unable to sync live placement records right now.");
    } finally {
      setSyncingLive(false);
    }
  };

  // Auto-evaluate immediately whenever user opens Placement Match or switches selection
  useEffect(() => {
    if (subTab === "placement" && selectedStudentId && selectedCompanyId) {
      handleMatch(selectedStudentId, selectedCompanyId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, selectedStudentId, selectedCompanyId]);

  const catalogDomains = [
    "All",
    ...Array.from(new Set(courses.map((c) => c.domain || "DSA & Core"))).sort(),
  ];

  const gapCourseCodes = new Set((matchResult?.gap_courses || []).map((g) => g.course_code));

  const selectedStudentObj = students.find((s) => s.id === selectedStudentId);
  const companyRankings = selectedStudentObj
    ? companies
        .map((c) => {
          const stuSkills = new Set((selectedStudentObj.skills || []).map((s) => s.toLowerCase()));
          const reqSkills = c.required_skills || [];
          const matched = reqSkills.filter((r) => stuSkills.has(r.toLowerCase())).length;
          const skillPct = reqSkills.length ? (matched / reqSkills.length) * 100 : 100;
          const normGpa = Math.min(100, Number(selectedStudentObj.gpa || 0) * 10);
          const score = Math.round((normGpa * 0.4 + skillPct * 0.6) * 10) / 10;
          const meetsGpa = Number(selectedStudentObj.gpa || 0) >= Number(c.min_gpa || 0);
          return {
            company: c,
            score,
            eligible: score >= 60 && meetsGpa,
          };
        })
        .sort((a, b) => b.score - a.score)
    : [];

  const filteredCourses = courses
    .filter((c) => {
      const t = catalogSearch.trim().toLowerCase();
      const matchSearch =
        !t ||
        c.course_code.toLowerCase().includes(t) ||
        c.title.toLowerCase().includes(t) ||
        (c.domain || "").toLowerCase().includes(t) ||
        (c.targeted_skills || []).some((s) => s.toLowerCase().includes(t));
      const matchLevel = catalogLevel === "All" || (c.difficulty || "Intermediate") === catalogLevel;
      const matchDomain = catalogDomain === "All" || (c.domain || "DSA & Core") === catalogDomain;
      const matchSaved = !savedOnly || savedCourses.includes(c.course_code);
      const matchGap = !gapOnly || gapCourseCodes.has(c.course_code);
      return matchSearch && matchLevel && matchDomain && matchSaved && matchGap;
    })
    .sort((a, b) => {
      if (catalogSort === "short") return a.duration_weeks - b.duration_weeks;
      if (catalogSort === "long") return b.duration_weeks - a.duration_weeks;
      if (catalogSort === "az") return a.title.localeCompare(b.title);
      return 0;
    });

  const resetCatalogFilters = () => {
    setCatalogSearch("");
    setCatalogLevel("All");
    setCatalogDomain("All");
    setCatalogSort("default");
    setSavedOnly(false);
    setGapOnly(false);
  };

  const askAboutCourse = (c: GapCourse) => {
    setActiveCourse(null);
    setSubTab("chat");
    handleSend(`Tell me about ${c.title} (${c.course_code}), its required skills, duration, and how it helps placements.`);
  };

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
            <span className="truncate">
              {firstName ? `Private to ${firstName}` : "Private account history"}
            </span>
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
                      {firstName
                        ? `Hi ${firstName}, how can I help today?`
                        : "How can I help on campus today?"}
                    </h1>
                    <p
                      className="text-[14.5px] mt-2 max-w-md"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {isStaffRole
                        ? "Your private campus assistant for student analytics, attendance risk, placement shortlists, and institutional policies."
                        : "Your private campus assistant for attendance rules, course syllabi, and placement eligibility — grounded in official records."}
                    </p>

                    <div className="grid sm:grid-cols-2 gap-3 w-full max-w-2xl mt-9">
                      {starterPrompts.map((sp) => (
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
          <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-8 space-y-6">
            {dataError && (
              <div
                className="px-4 py-3 rounded-lg text-[13px] font-medium"
                style={{ background: "#FBEAEA", border: "1px solid #EBC2C2", color: "#962626" }}
              >
                {dataError}
              </div>
            )}

            {/* Live Sync Status Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold bg-[#E3F4ED] text-[#0B5D40]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1C8A43]" />
                  Live Sync Active
                </span>
                <span style={{ color: "var(--text-secondary)" }}>
                  <strong>{students.length}</strong> students (
                  <strong>{students.filter((s) => s.is_live_account).length}</strong> live accounts) ·{" "}
                  <strong>{companies.length}</strong> recruiters
                  {lastSyncedAt ? ` · Synced ${lastSyncedAt}` : ""}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSyncLive}
                disabled={syncingLive}
                className="btn-ghost py-1.5 px-3 text-[12px]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingLive ? "animate-spin" : ""}`} />
                {syncingLive ? "Syncing…" : "Refresh Live Data"}
              </button>
            </div>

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
                      {s.name} ({s.id}) — {Number(s.gpa).toFixed(2)} GPA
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
                  onClick={() => handleMatch()}
                  disabled={matching || !selectedStudentId || !selectedCompanyId}
                  className="btn-primary w-full h-10 justify-center"
                >
                  {matching ? "Checking…" : "Evaluate"}
                </button>
              </div>
            </div>

            {companyRankings.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#122620]">
                    All Recruiters Ranked for {selectedStudentObj?.name}
                  </span>
                  <span style={{ color: "var(--text-muted)" }}>Click any company to inspect</span>
                </div>
                <div className="flex gap-2.5 overflow-x-auto pb-1">
                  {companyRankings.map(({ company, score, eligible }) => {
                    const active = company.id === selectedCompanyId;
                    return (
                      <button
                        key={company.id}
                        type="button"
                        onClick={() => {
                          setSelectedCompanyId(company.id);
                          handleMatch(selectedStudentId, company.id);
                        }}
                        className="nav-pill flex-shrink-0 text-left px-3.5 py-2.5 rounded-xl border min-w-[175px]"
                        style={{
                          background: active ? "#122620" : "#FFFFFF",
                          borderColor: active ? "#122620" : "#DDD6C8",
                          color: active ? "#F4F1EA" : "#122620",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 text-[12.5px] font-semibold">
                          <span className="truncate">{company.name}</span>
                          <span
                            className="mono text-[11px] font-bold"
                            style={{ color: active ? "#6EE7B7" : eligible ? "#0B5D40" : "#962626" }}
                          >
                            {score}%
                          </span>
                        </div>
                        <div
                          className="text-[11px] truncate mt-0.5"
                          style={{ color: active ? "#B7C7C1" : "var(--text-muted)" }}
                        >
                          {company.target_role} · {eligible ? "Eligible" : "Gap"}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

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
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`badge ${matchResult.is_eligible ? "badge-allow" : "badge-block"}`}>
                        {matchResult.is_eligible ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <XCircle className="w-3 h-3" />
                        )}
                        {matchResult.is_eligible ? "Eligible" : "Not eligible"}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSubTab("chat");
                          handleSend(
                            `Create a focused 2-week preparation plan for ${matchResult.student_name} to qualify for ${matchResult.company_name} (${matchResult.target_role}), addressing missing skills: ${matchResult.missing_skills.join(", ") || "none"}.`
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122620] text-[#F4F1EA] text-[11.5px] font-semibold hover:bg-[#0F6B5B]"
                      >
                        <Sparkles className="w-3 h-3" />
                        Ask AI Coach
                      </button>
                    </div>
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

                  <div className="flex flex-wrap gap-2 pt-1">
                    <span className={`badge ${matchResult.eligibility_score >= 60 ? "badge-allow" : "badge-block"}`}>
                      {matchResult.eligibility_score >= 60 ? "✓" : "✗"} Score ≥ 60%
                    </span>
                    <span className={`badge ${matchResult.meets_gpa_cutoff ? "badge-allow" : "badge-block"}`}>
                      {matchResult.meets_gpa_cutoff ? "✓" : "✗"} GPA Cutoff
                    </span>
                    <span className={`badge ${matchResult.meets_attendance_cutoff ? "badge-allow" : "badge-block"}`}>
                      {matchResult.meets_attendance_cutoff ? "✓" : "✗"} Attendance Cutoff
                    </span>
                    {matchResult.communication_score !== null && matchResult.communication_score !== undefined && (
                      <span className="badge" style={{ background: "#E3F2EE", color: "#0F6B5B", border: "1px solid #B7DEC9" }}>
                        Voice Comm: {matchResult.communication_score}/100
                      </span>
                    )}
                    {matchResult.ats_resume_score !== null && matchResult.ats_resume_score !== undefined && (
                      <span className="badge" style={{ background: "#FDF2DF", color: "#8A4F07", border: "1px solid #EBD0A2" }}>
                        ATS Resume: {matchResult.ats_resume_score}/100
                      </span>
                    )}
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
                          <div className="flex items-center gap-2 mt-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                setCatalogSearch(gc.course_code);
                                setSubTab("catalog");
                              }}
                              className="text-[11.5px] font-medium px-2.5 py-1 rounded-md bg-white text-[#122620] hover:bg-[#ECE7DC]"
                              style={{ border: "1px solid var(--border)" }}
                            >
                              View course
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSubTab("chat");
                                handleSend(`How does ${gc.title} (${gc.course_code}) help me qualify for ${matchResult.company_name}?`);
                              }}
                              className="text-[11.5px] font-semibold px-2.5 py-1 rounded-md bg-[#122620] text-[#F4F1EA] hover:bg-[#0F6B5B]"
                            >
                              Ask AI
                            </button>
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
          <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-7 space-y-5">
            {/* Catalog Summary Header */}
            <div
              className="rounded-2xl p-5 bg-[#FAF8F4] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              style={{ border: "1px solid var(--border)" }}
            >
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#0F6B5B]">
                  AMYPO Curriculum Hub
                </div>
                <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#122620] mt-0.5">
                  Interactive Course Catalog
                </h2>
                <p className="text-[12.5px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  Explore official certification tracks, filter by skill or difficulty, bookmark favorites, and ask the AI tutor about any course.
                </p>
              </div>
              <div className="grid grid-cols-3 divide-x rounded-xl bg-white overflow-hidden flex-shrink-0" style={{ border: "1px solid var(--border)" }}>
                <div className="px-4 py-2.5 text-center">
                  <div className="text-[18px] font-bold text-[#122620]">{courses.length}</div>
                  <div className="text-[10.5px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Courses</div>
                </div>
                <div className="px-4 py-2.5 text-center">
                  <div className="text-[18px] font-bold text-[#0F6B5B]">{Math.max(0, catalogDomains.length - 1)}</div>
                  <div className="text-[10.5px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Tracks</div>
                </div>
                <div className="px-4 py-2.5 text-center">
                  <div className="text-[18px] font-bold text-[#B4690E]">{savedCourses.length}</div>
                  <div className="text-[10.5px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Saved</div>
                </div>
              </div>
            </div>

            {/* Search, Difficulty, Sort & Saved Controls */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--text-muted)" }}
                />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search by code, title, track, or skill…"
                  className="input-field pl-9 h-10"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg p-0.5 bg-[#FAF8F4]" style={{ border: "1px solid var(--border)" }}>
                  {["All", "Beginner", "Intermediate", "Advanced"].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setCatalogLevel(lvl)}
                      className="px-2.5 py-1.5 rounded-md text-[12px] font-medium transition-colors"
                      style={{
                        background: catalogLevel === lvl ? "#122620" : "transparent",
                        color: catalogLevel === lvl ? "#F4F1EA" : "#3E524C",
                      }}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>

                <select
                  value={catalogSort}
                  onChange={(e) => setCatalogSort(e.target.value as any)}
                  className="input-field h-9 py-0 px-3 text-[12px] w-auto"
                  aria-label="Sort courses"
                >
                  <option value="default">Sort: Track</option>
                  <option value="short">Shortest first</option>
                  <option value="long">Longest first</option>
                  <option value="az">Title A–Z</option>
                </select>

                <button
                  type="button"
                  onClick={() => setSavedOnly((v) => !v)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[12px] font-semibold transition-colors"
                  style={{
                    background: savedOnly ? "#FDF2DF" : "#FFFFFF",
                    color: savedOnly ? "#8A4F07" : "#3E524C",
                    border: `1px solid ${savedOnly ? "#EBD0A2" : "var(--border)"}`,
                  }}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  Saved ({savedCourses.length})
                </button>
                {gapCourseCodes.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setGapOnly((v) => !v)}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[12px] font-semibold transition-colors"
                    style={{
                      background: gapOnly ? "#E3F2EE" : "#FFFFFF",
                      color: gapOnly ? "#0F6B5B" : "#3E524C",
                      border: `1px solid ${gapOnly ? "#B7DEC9" : "var(--border)"}`,
                    }}
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    For Skill Gaps ({gapCourseCodes.size})
                  </button>
                )}
              </div>
            </div>

            {/* Domain Filter Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {catalogDomains.map((dom) => {
                const active = catalogDomain === dom;
                return (
                  <button
                    key={dom}
                    type="button"
                    onClick={() => setCatalogDomain(dom)}
                    className="px-3 py-1 rounded-full text-[11.5px] font-medium transition-colors"
                    style={{
                      background: active ? "#E3F2EE" : "#FAF8F4",
                      color: active ? "#0F6B5B" : "#3E524C",
                      border: `1px solid ${active ? "#B7DEC9" : "var(--border)"}`,
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    {dom}
                  </button>
                );
              })}
              <span className="ml-auto text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                Showing {filteredCourses.length} of {courses.length}
              </span>
            </div>

            {/* Course Grid or Empty State */}
            {filteredCourses.length === 0 ? (
              <div
                className="rounded-xl p-10 text-center bg-[#FAF8F4] space-y-3"
                style={{ border: "1px solid var(--border)" }}
              >
                <p className="text-[14px] font-semibold text-[#122620]">No courses match your current filters.</p>
                <button
                  type="button"
                  onClick={resetCatalogFilters}
                  className="btn-primary text-[12.5px] py-2 px-4"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-4">
                {filteredCourses.map((c) => {
                  const diff = c.difficulty || "Intermediate";
                  const diffStyle =
                    diff === "Beginner"
                      ? { background: "#E3F4ED", color: "#0B5D40" }
                      : diff === "Advanced"
                      ? { background: "#122620", color: "#F4F1EA" }
                      : { background: "#FDF2DF", color: "#8A4F07" };
                  const isSaved = savedCourses.includes(c.course_code);

                  return (
                    <div
                      key={c.course_code}
                      className="rounded-xl p-5 flex flex-col justify-between bg-[#FAF8F4] hover:bg-white hover:shadow-sm transition-all"
                      style={{ border: "1px solid var(--border)" }}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="mono text-[11px] font-bold text-[#0F6B5B] truncate">
                              {c.course_code}
                            </span>
                            <span
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                              style={diffStyle}
                            >
                              {diff}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleSaveCourse(c.course_code)}
                            className="p-1 rounded-md hover:bg-[#ECE7DC] transition-colors flex-shrink-0"
                            title={isSaved ? "Remove bookmark" : "Bookmark course"}
                            aria-label={isSaved ? "Remove bookmark" : "Bookmark course"}
                          >
                            {isSaved ? (
                              <BookmarkCheck className="w-4 h-4 text-[#B4690E]" />
                            ) : (
                              <Bookmark className="w-4 h-4 text-[#5E706A]" />
                            )}
                          </button>
                        </div>

                        <h3 className="text-[14.5px] font-semibold text-[#122620] leading-snug">
                          {c.title}
                        </h3>

                        <div className="flex items-center gap-3 mt-1.5 text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {c.duration_weeks} weeks
                          </span>
                          <span>·</span>
                          <span>{c.domain || "DSA & Core"}</span>
                        </div>

                        <p
                          className="text-[12.5px] mt-2.5 leading-relaxed line-clamp-3"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {c.syllabus_summary}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 space-y-3" style={{ borderTop: "1px solid var(--border)" }}>
                        {c.targeted_skills && c.targeted_skills.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {c.targeted_skills.slice(0, 4).map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => setCatalogSearch(s)}
                                className="text-[11px] font-medium px-2 py-0.5 rounded bg-white text-[#122620] hover:border-[#0F6B5B] transition-colors"
                                style={{ border: "1px solid var(--border)" }}
                                title={`Filter courses by ${s}`}
                              >
                                {s}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveCourse(c)}
                            className="flex-1 py-1.5 px-2.5 rounded-lg text-[12px] font-medium bg-white text-[#122620] hover:bg-[#ECE7DC] transition-colors"
                            style={{ border: "1px solid var(--border)" }}
                          >
                            View details
                          </button>
                          <button
                            type="button"
                            onClick={() => askAboutCourse(c)}
                            className="flex-1 py-1.5 px-2.5 rounded-lg text-[12px] font-semibold bg-[#122620] text-[#F4F1EA] hover:bg-[#0F6B5B] inline-flex items-center justify-center gap-1 transition-colors"
                          >
                            <Sparkles className="w-3 h-3" />
                            Ask AI
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Course Detail Modal */}
            {activeCourse && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-[#122620]/45 backdrop-blur-sm p-4"
                onClick={() => setActiveCourse(null)}
              >
                <div
                  className="w-full max-w-lg rounded-2xl bg-white p-6 space-y-4 shadow-2xl"
                  style={{ border: "1px solid var(--border)" }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="mono text-[11.5px] font-bold text-[#0F6B5B]">
                          {activeCourse.course_code}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FAF8F4] border border-[#DDD6C8] text-[#3E524C]">
                          {activeCourse.domain || "DSA & Core"}
                        </span>
                      </div>
                      <h3 className="text-[19px] font-semibold text-[#122620] mt-1">
                        {activeCourse.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveCourse(null)}
                      className="p-1 text-[#5E706A] hover:text-[#122620]"
                      aria-label="Close modal"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[12px]" style={{ color: "var(--text-secondary)" }}>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#0F6B5B]" />
                      {activeCourse.duration_weeks} weeks (~{Math.max(4, Math.round(activeCourse.duration_weeks * 0.75))} hrs/wk)
                    </span>
                    <span>·</span>
                    <span>Level: <strong>{activeCourse.difficulty || "Intermediate"}</strong></span>
                  </div>

                  <p className="text-[13.5px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {activeCourse.syllabus_summary}
                  </p>

                  {activeCourse.targeted_skills && activeCourse.targeted_skills.length > 0 && (
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: "var(--text-muted)" }}>
                        Targeted Skills
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeCourse.targeted_skills.map((s) => (
                          <span
                            key={s}
                            className="px-2.5 py-1 rounded-md text-[12px] font-medium bg-[#E3F2EE] text-[#0F6B5B]"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2" style={{ borderTop: "1px solid var(--border)" }}>
                    <button
                      type="button"
                      onClick={() => toggleSaveCourse(activeCourse.course_code)}
                      className="btn-ghost text-[12.5px]"
                    >
                      {savedCourses.includes(activeCourse.course_code) ? (
                        <>
                          <BookmarkCheck className="w-3.5 h-3.5 text-[#B4690E]" /> Saved
                        </>
                      ) : (
                        <>
                          <Bookmark className="w-3.5 h-3.5" /> Save course
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => askAboutCourse(activeCourse)}
                      className="btn-primary text-[12.5px]"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Ask AI Tutor
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
