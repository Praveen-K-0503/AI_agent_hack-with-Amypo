import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import {
  Bot,
  Database,
  Plus,
  RefreshCw,
  Trash2,
  Trophy,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";

interface KnowledgeDoc {
  record_id: string;
  title: string;
  category: string;
  snippet: string;
  char_count: number;
}

interface CompanySummary {
  id: string;
  name: string;
  target_role: string;
  package_lpa: number;
}

interface RankedStudent {
  student_id: string;
  student_name: string;
  student_gpa: number;
  student_attendance: number;
  eligibility_score: number;
  is_eligible: boolean;
  skills_match_pct: number;
  missing_skills: string[];
}

interface AgentInfo {
  id: string;
  name: string;
  role: string;
  responsibility: string;
}

export function KnowledgeHubPanel() {
  const { hasPermission } = useAuth();
  const canIngest = hasPermission("incidents:write") || hasPermission("agents:manage");
  const canDelete = hasPermission("agents:manage");

  const [section, setSection] = useState<"ranking" | "ingest" | "agents">("ranking");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Company Ranking state
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [selectedCompany, setSelectedCompany] = useState("");
  const [rankingData, setRankingData] = useState<{
    company_name: string;
    target_role: string;
    total_students: number;
    eligible_count: number;
    avg_score: number;
    top_missing_skills: { skill: string; students_missing: number }[];
    recommendations: RankedStudent[];
  } | null>(null);
  const [rankingLoading, setRankingLoading] = useState(false);

  // Knowledge Ingestion state
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docCategory, setDocCategory] = useState("course");
  const [docContent, setDocContent] = useState("");
  const [savingDoc, setSavingDoc] = useState(false);

  // Multi-Agent Catalog
  const [agents, setAgents] = useState<AgentInfo[]>([]);

  const loadCompanies = useCallback(async () => {
    try {
      const res = await axios.get<CompanySummary[]>(getApiUrl("/api/v1/placement/companies"));
      const list = Array.isArray(res.data) ? res.data : [];
      setCompanies(list);
      if (list.length > 0 && !selectedCompany) {
        setSelectedCompany(list[0].id);
      }
    } catch {
      setCompanies([]);
    }
  }, [selectedCompany]);

  const loadRanking = useCallback(async (companyId: string) => {
    if (!companyId) return;
    setRankingLoading(true);
    try {
      const res = await axios.get(getApiUrl(`/api/v1/placement/company/${companyId}/recommendations?limit=10`));
      setRankingData(res.data);
    } catch {
      setRankingData(null);
    } finally {
      setRankingLoading(false);
    }
  }, []);

  const loadDocs = useCallback(async () => {
    setDocsLoading(true);
    try {
      const res = await axios.get<KnowledgeDoc[]>(getApiUrl("/api/v1/qa/documents"));
      setDocs(Array.isArray(res.data) ? res.data : []);
    } catch {
      setDocs([]);
    } finally {
      setDocsLoading(false);
    }
  }, []);

  const loadAgents = useCallback(async () => {
    try {
      const res = await axios.get<AgentInfo[]>(getApiUrl("/api/v1/qa/agents"));
      setAgents(Array.isArray(res.data) ? res.data : []);
    } catch {
      setAgents([]);
    }
  }, []);

  useEffect(() => {
    loadCompanies();
    loadAgents();
  }, [loadCompanies, loadAgents]);

  useEffect(() => {
    if (selectedCompany) loadRanking(selectedCompany);
  }, [selectedCompany, loadRanking]);

  useEffect(() => {
    if (section === "ingest") loadDocs();
  }, [section, loadDocs]);

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingDoc(true);
    try {
      const res = await axios.post(getApiUrl("/api/v1/qa/ingest"), {
        title: docTitle.trim(),
        category: docCategory,
        content: docContent.trim(),
      });
      setDocTitle("");
      setDocContent("");
      setBanner({ type: "success", text: `Indexed "${res.data.title}" (${res.data.record_id}).` });
      await loadDocs();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setBanner({ type: "error", text: typeof detail === "string" ? detail : "Unable to ingest document." });
    } finally {
      setSavingDoc(false);
    }
  };

  const handleDeleteDoc = async (recordId: string) => {
    setBanner(null);
    try {
      await axios.delete(getApiUrl(`/api/v1/qa/documents/${recordId}`));
      setDocs((prev) => prev.filter((d) => d.record_id !== recordId));
      setBanner({ type: "success", text: `Removed ${recordId} from knowledge index.` });
    } catch {
      setBanner({ type: "error", text: "Unable to delete document." });
    }
  };

  return (
    <div className="glass-panel rounded-xl overflow-hidden">
      <div
        className="px-5 py-3 flex flex-wrap items-center justify-between gap-3"
        style={{ borderBottom: "1px solid var(--border)", background: "#FAF8F4" }}
      >
        <div className="flex items-center gap-5 text-[13px] font-medium">
          {(
            [
              { id: "ranking", label: "Top Candidates", icon: Trophy },
              { id: "ingest", label: "Knowledge Base", icon: Database },
              { id: "agents", label: "AI Pipeline (9 Agents)", icon: Bot },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setSection(tab.id);
                  setBanner(null);
                }}
                className="relative py-2 inline-flex items-center gap-1.5 transition-colors"
                style={{ color: active ? "#122620" : "#6A7A74", fontWeight: active ? 600 : 500 }}
              >
                <Icon className="w-3.5 h-3.5" style={{ color: active ? "#0F6B5B" : "#8A9993" }} />
                <span>{tab.label}</span>
                {active && (
                  <span className="absolute -bottom-[13px] left-0 right-0 h-[2px]" style={{ background: "#0F6B5B" }} />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {banner && (
        <div
          className="px-5 py-2.5 text-[12.5px] font-medium flex items-center gap-2"
          style={{
            background: banner.type === "error" ? "#FBEAEA" : "#E3F4ED",
            color: banner.type === "error" ? "#962626" : "#0B5D40",
            borderBottom: "1px solid var(--border)",
          }}
        >
          {banner.type === "error" ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{banner.text}</span>
        </div>
      )}

      {section === "ranking" && (
        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <select
              value={selectedCompany}
              onChange={(e) => setSelectedCompany(e.target.value)}
              className="input-field h-10 sm:w-80 text-[13px]"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.target_role} ({c.package_lpa} LPA)
                </option>
              ))}
            </select>

            {rankingData && (
              <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
                <span style={{ color: "var(--text-muted)" }}>
                  Eligible:{" "}
                  <strong className="text-[#0B5D40]">
                    {rankingData.eligible_count} / {rankingData.total_students}
                  </strong>
                </span>
                <span style={{ color: "var(--text-muted)" }}>
                  Avg score: <strong className="text-[#122620]">{rankingData.avg_score}%</strong>
                </span>
              </div>
            )}
          </div>

          {rankingLoading ? (
            <div className="py-8 text-center text-[13px]" style={{ color: "var(--text-muted)" }}>
              Ranking candidates…
            </div>
          ) : rankingData ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    className="text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}
                  >
                    <th className="py-2.5 pr-4">Student</th>
                    <th className="py-2.5 pr-4">GPA</th>
                    <th className="py-2.5 pr-4">Skills Match</th>
                    <th className="py-2.5 pr-4">Eligibility</th>
                    <th className="py-2.5">Missing Skills</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border)" }}>
                  {rankingData.recommendations.map((s) => (
                    <tr key={s.student_id} className="hover:bg-[#FAF8F4]">
                      <td className="py-2.5 pr-4 text-[13px] font-semibold text-[#122620]">
                        {s.student_name}{" "}
                        <span className="mono text-[11px] font-normal" style={{ color: "var(--text-muted)" }}>
                          {s.student_id}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-[12.5px] mono">{s.student_gpa.toFixed(2)}</td>
                      <td className="py-2.5 pr-4 text-[12.5px]">{s.skills_match_pct.toFixed(0)}%</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                          style={{
                            background: s.is_eligible ? "#E3F4ED" : "#FDF2DF",
                            color: s.is_eligible ? "#0B5D40" : "#8A4F07",
                          }}
                        >
                          {s.eligibility_score.toFixed(1)}%
                        </span>
                      </td>
                      <td className="py-2.5 text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                        {s.missing_skills.length > 0 ? s.missing_skills.join(", ") : "None"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}

      {section === "ingest" && (
        <div className="p-5 space-y-5">
          {canIngest && (
            <form onSubmit={handleIngest} className="space-y-3 pb-5" style={{ borderBottom: "1px solid var(--border)" }}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Document title"
                  className="input-field h-10 sm:col-span-2 text-[13px]"
                />
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value)}
                  className="input-field h-10 text-[13px]"
                >
                  <option value="course">Course</option>
                  <option value="policy">Policy</option>
                  <option value="faq">FAQ</option>
                  <option value="placement_rules">Placement rules</option>
                </select>
              </div>
              <textarea
                required
                minLength={10}
                rows={3}
                value={docContent}
                onChange={(e) => setDocContent(e.target.value)}
                placeholder="Paste verified AMYPO policy, syllabus, or FAQ content to index…"
                className="input-field py-2.5 text-[13px] resize-y"
              />
              <div className="flex items-center justify-between">
                <span className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                  Indexed documents are immediately searchable by HybridRAGAgent.
                </span>
                <button type="submit" disabled={savingDoc} className="btn-primary py-1.5 px-4 text-[12.5px]">
                  <Plus className="w-3.5 h-3.5" />
                  <span>{savingDoc ? "Indexing…" : "Add to index"}</span>
                </button>
              </div>
            </form>
          )}

          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-semibold text-[#122620]">
              {docs.length} live database document(s) + 563 corpus records
            </span>
            <button onClick={loadDocs} className="btn-ghost py-1 px-2.5 text-[12px]">
              <RefreshCw className={`w-3.5 h-3.5 ${docsLoading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y" style={{ borderColor: "var(--border)" }}>
            {docs.map((d) => (
              <div key={d.record_id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-[#122620]">
                    {d.title}{" "}
                    <span className="mono text-[10.5px] font-normal text-[#0F6B5B]">{d.record_id}</span>
                  </div>
                  <p className="text-[11.5px] line-clamp-1 mt-0.5" style={{ color: "var(--text-muted)" }}>
                    {d.snippet}
                  </p>
                </div>
                {canDelete && (
                  <button
                    onClick={() => handleDeleteDoc(d.record_id)}
                    className="p-1.5 rounded text-[#962626] hover:bg-[#FBEAEA]"
                    title="Delete document"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {section === "agents" && (
        <div className="p-5 divide-y" style={{ borderColor: "var(--border)" }}>
          {agents.map((a, idx) => (
            <div key={a.id} className="py-3.5 flex items-start gap-3">
              <span
                className="w-7 h-7 rounded-md flex items-center justify-center text-[11.5px] font-bold flex-shrink-0"
                style={{ background: "#E3F2EE", color: "#0F6B5B" }}
              >
                {idx + 1}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-[#122620]">{a.name}</span>
                  <span className="mono text-[11px] px-1.5 py-0.5 rounded bg-[#F1ECE3] text-[#3E524C]">
                    {a.role}
                  </span>
                </div>
                <p className="text-[12.5px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  {a.responsibility}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
