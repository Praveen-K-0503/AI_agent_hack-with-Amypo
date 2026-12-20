import { useMemo, useState } from "react";
import { Network, Sparkles, CheckCircle2, FileText, Target, Layers, Info } from "lucide-react";

export interface CompetencySkillInput {
  id?: string;
  skill_name: string;
  proficiency: string;
  source?: string;
}

interface SkillCompetencyGraphProps {
  skills: CompetencySkillInput[];
  resumeSkills?: string[];
  careerGoal?: string | null;
  studentName?: string;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  onRemoveSkill?: (id: string) => void;
}

type DomainId =
  | "programming"
  | "data_ai"
  | "web"
  | "database"
  | "cloud_devops"
  | "cs_core"
  | "soft"
  | "other";

interface DomainMeta {
  id: DomainId;
  label: string;
  short: string;
  color: string;
  bg: string;
}

const DOMAINS: Record<DomainId, DomainMeta> = {
  programming: { id: "programming", label: "Programming & Languages", short: "Core Code", color: "#0F6B5B", bg: "#E3F2EE" },
  data_ai: { id: "data_ai", label: "Data Science & AI/ML", short: "Data & AI", color: "#1C8A43", bg: "#E3F4ED" },
  web: { id: "web", label: "Web & Full-Stack", short: "Web Stack", color: "#2D5A7B", bg: "#E8F0F6" },
  database: { id: "database", label: "Databases & Analytics", short: "Databases", color: "#6E5A3C", bg: "#F4EFE6" },
  cloud_devops: { id: "cloud_devops", label: "Cloud & DevOps", short: "Cloud/Ops", color: "#B4690E", bg: "#FDF2DF" },
  cs_core: { id: "cs_core", label: "CS Fundamentals", short: "CS Core", color: "#122620", bg: "#E7ECEA" },
  soft: { id: "soft", label: "Leadership & Soft Skills", short: "Soft Skills", color: "#7B4B6A", bg: "#F4ECF1" },
  other: { id: "other", label: "Domain & Tools", short: "Tools", color: "#4D5F59", bg: "#EDF0EE" },
};

const DOMAIN_KEYWORDS: Record<Exclude<DomainId, "other">, string[]> = {
  programming: [
    "python", "java", "c++", "cpp", "c#", "csharp", "golang", "go", "rust", "kotlin",
    "swift", "scala", "r", "ruby", "php", "perl", "matlab", "bash", "shell", "c ",
  ],
  data_ai: [
    "machine learning", "ml", "deep learning", "dl", "ai", "artificial intelligence",
    "nlp", "natural language", "computer vision", "cv", "pytorch", "tensorflow",
    "keras", "scikit", "sklearn", "xgboost", "pandas", "numpy", "data science",
    "data analysis", "llm", "rag", "transformers", "langchain", "opencv", "statistics",
    "power bi", "tableau", "matplotlib", "seaborn", "feature engineering",
  ],
  web: [
    "javascript", "js", "typescript", "ts", "react", "next", "nextjs", "vue", "angular",
    "html", "css", "tailwind", "node", "nodejs", "express", "fastapi", "flask", "django",
    "spring", "rest", "api", "graphql", "vite", "webpack", "redux", "fullstack", "frontend",
    "backend", "bootstrap", "sass", "ui/ux", "figma",
  ],
  database: [
    "sql", "postgres", "postgresql", "mysql", "sqlite", "mongodb", "mongo", "redis",
    "oracle", "cassandra", "dynamodb", "firebase", "supabase", "elasticsearch",
    "neo4j", "prisma", "sqlalchemy", "snowflake", "bigquery", "dbms", "nosql",
  ],
  cloud_devops: [
    "docker", "kubernetes", "k8s", "aws", "azure", "gcp", "google cloud", "cloud",
    "devops", "ci/cd", "cicd", "github actions", "jenkins", "terraform", "ansible",
    "linux", "nginx", "git", "github", "gitlab", "helm", "prometheus", "grafana",
    "microservices", "serverless", "vercel", "render",
  ],
  cs_core: [
    "dsa", "data structures", "algorithms", "oop", "oops", "operating system", "os",
    "networking", "computer networks", "system design", "compiler", "cryptography",
    "cybersecurity", "security", "testing", "unit test", "pytest", "jest", "agile",
    "software engineering", "competitive programming", "leetcode",
  ],
  soft: [
    "communication", "leadership", "teamwork", "problem solving", "presentation",
    "public speaking", "time management", "mentoring", "collaboration", "critical thinking",
    "project management", "negotiation", "adaptability", "writing", "research",
  ],
};

// Normalized cross-skill relationship pairs (synergies & prerequisites)
const SKILL_RELATIONS: [string, string][] = [
  ["python", "machine learning"], ["python", "deep learning"], ["python", "pandas"],
  ["python", "numpy"], ["python", "fastapi"], ["python", "django"], ["python", "flask"],
  ["python", "data science"], ["python", "data analysis"], ["python", "pytorch"],
  ["python", "tensorflow"], ["python", "scikit-learn"], ["python", "nlp"],
  ["python", "dsa"], ["python", "sql"],
  ["machine learning", "deep learning"], ["machine learning", "scikit-learn"],
  ["machine learning", "xgboost"], ["machine learning", "data science"],
  ["machine learning", "statistics"], ["machine learning", "nlp"],
  ["machine learning", "computer vision"], ["machine learning", "pandas"],
  ["deep learning", "pytorch"], ["deep learning", "tensorflow"],
  ["deep learning", "nlp"], ["deep learning", "computer vision"],
  ["nlp", "llm"], ["nlp", "rag"], ["llm", "rag"], ["llm", "transformers"],
  ["pandas", "numpy"], ["pandas", "data analysis"], ["pandas", "matplotlib"],
  ["data analysis", "sql"], ["data analysis", "power bi"], ["data analysis", "tableau"],
  ["javascript", "typescript"], ["javascript", "react"], ["javascript", "node.js"],
  ["javascript", "html"], ["javascript", "css"], ["javascript", "express"],
  ["typescript", "react"], ["typescript", "next.js"], ["typescript", "node.js"],
  ["react", "next.js"], ["react", "tailwind"], ["react", "redux"], ["react", "vite"],
  ["html", "css"], ["css", "tailwind"], ["html", "javascript"],
  ["node.js", "express"], ["node.js", "mongodb"], ["node.js", "rest api"],
  ["fastapi", "postgresql"], ["fastapi", "docker"], ["fastapi", "rest api"],
  ["fastapi", "sqlalchemy"], ["fastapi", "python"],
  ["django", "postgresql"], ["flask", "sql"],
  ["java", "spring boot"], ["java", "dsa"], ["java", "oop"],
  ["c++", "dsa"], ["c++", "algorithms"], ["c++", "data structures"],
  ["dsa", "system design"], ["dsa", "algorithms"], ["dsa", "data structures"],
  ["sql", "postgresql"], ["sql", "mysql"], ["sql", "sqlite"], ["sql", "dbms"],
  ["postgresql", "sqlalchemy"], ["postgresql", "supabase"], ["postgresql", "docker"],
  ["mongodb", "express"], ["redis", "docker"], ["redis", "system design"],
  ["docker", "kubernetes"], ["docker", "ci/cd"], ["docker", "aws"], ["docker", "linux"],
  ["kubernetes", "aws"], ["kubernetes", "gcp"], ["kubernetes", "terraform"],
  ["aws", "terraform"], ["aws", "ci/cd"], ["aws", "linux"],
  ["git", "github"], ["git", "ci/cd"], ["github", "github actions"],
  ["ci/cd", "github actions"], ["ci/cd", "testing"],
  ["system design", "microservices"], ["system design", "aws"],
  ["cybersecurity", "networking"], ["cybersecurity", "linux"],
  ["communication", "leadership"], ["leadership", "teamwork"],
  ["teamwork", "project management"], ["problem solving", "dsa"],
];

const GOAL_RECOMMENDATIONS: { keywords: string[]; skills: string[] }[] = [
  { keywords: ["ai", "ml", "machine learning", "data scien"], skills: ["Python", "SQL", "Machine Learning", "PyTorch", "Docker", "Statistics"] },
  { keywords: ["data analyst", "analytics", "bi"], skills: ["SQL", "Python", "Pandas", "Power BI", "Statistics", "Tableau"] },
  { keywords: ["full stack", "fullstack", "web", "frontend", "react"], skills: ["JavaScript", "TypeScript", "React", "Node.js", "SQL", "Git"] },
  { keywords: ["backend", "api", "software engineer", "sde", "swe"], skills: ["Python", "DSA", "SQL", "REST API", "Docker", "System Design"] },
  { keywords: ["cloud", "devops", "sre", "infra"], skills: ["Linux", "Docker", "Kubernetes", "AWS", "CI/CD", "Terraform"] },
  { keywords: ["cyber", "security", "infosec"], skills: ["Linux", "Networking", "Cybersecurity", "Python", "Docker", "Cryptography"] },
];

function normalize(name: string): string {
  const s = name.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (s === "js") return "javascript";
  if (s === "ts") return "typescript";
  if (s === "node" || s === "nodejs") return "node.js";
  if (s === "next" || s === "nextjs") return "next.js";
  if (s === "postgres") return "postgresql";
  if (s === "k8s") return "kubernetes";
  if (s === "ml") return "machine learning";
  if (s === "dl") return "deep learning";
  if (s === "sklearn" || s === "scikit") return "scikit-learn";
  if (s === "spring") return "spring boot";
  if (s === "tailwindcss") return "tailwind";
  if (s === "rest" || s === "apis") return "rest api";
  if (s === "data structures and algorithms" || s === "data structures & algorithms") return "dsa";
  if (s === "cpp") return "c++";
  if (s === "oops") return "oop";
  return s;
}

function classifyDomain(skillName: string): DomainId {
  const norm = normalize(skillName);
  for (const [domain, keywords] of Object.entries(DOMAIN_KEYWORDS) as [Exclude<DomainId, "other">, string[]][]) {
    for (const kw of keywords) {
      const k = kw.trim();
      const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, "i").test(norm)) {
        return domain;
      }
    }
  }
  return "other";
}

function proficiencyScore(prof: string, status: NodeStatus): number {
  if (status === "gap") return 0;
  if (status === "resume") return 48;
  const p = prof.toLowerCase();
  if (p === "advanced" || p === "expert") return 92;
  if (p === "intermediate") return 66;
  return 38;
}

type NodeStatus = "mastered" | "intermediate" | "developing" | "resume" | "gap";

interface GraphNode {
  id: string;
  rawId?: string;
  name: string;
  norm: string;
  domain: DomainId;
  proficiency: string;
  source: string;
  status: NodeStatus;
  score: number;
  x: number;
  y: number;
  r: number;
}

interface GraphEdge {
  id: string;
  from: string;
  to: string;
  kind: "domain" | "synergy" | "gap";
}

interface DomainHub {
  domain: DomainId;
  meta: DomainMeta;
  x: number;
  y: number;
  count: number;
  avgScore: number;
}

function getRecommendedSkills(careerGoal?: string | null): string[] {
  const low = (careerGoal || "").toLowerCase();
  if (low) {
    for (const rec of GOAL_RECOMMENDATIONS) {
      if (rec.keywords.some((k) => low.includes(k))) return rec.skills;
    }
  }
  return ["Python", "SQL", "DSA", "Git", "Docker", "System Design"];
}

function statusMeta(status: NodeStatus) {
  switch (status) {
    case "mastered":
      return { label: "Advanced", fill: "#E3F4ED", stroke: "#1C8A43", text: "#0B5D40", dot: "#1C8A43" };
    case "intermediate":
      return { label: "Intermediate", fill: "#E3F2EE", stroke: "#0F6B5B", text: "#0F6B5B", dot: "#0F6B5B" };
    case "developing":
      return { label: "Beginner", fill: "#FDF2DF", stroke: "#B4690E", text: "#8A4F07", dot: "#B4690E" };
    case "resume":
      return { label: "Resume Detected", fill: "#EBF3F7", stroke: "#2D5A7B", text: "#234964", dot: "#2D5A7B" };
    case "gap":
      return { label: "Recommended Gap", fill: "#FBEAEA", stroke: "#B43434", text: "#962626", dot: "#B43434" };
  }
}

export function SkillCompetencyGraph({
  skills,
  resumeSkills = [],
  careerGoal,
  studentName,
  title = "Skill Intelligence & Competency Graph",
  subtitle,
  compact = false,
  onRemoveSkill,
}: SkillCompetencyGraphProps) {
  const [selectedDomain, setSelectedDomain] = useState<DomainId | "all">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "strong" | "developing" | "gaps">("all");
  const [showGaps, setShowGaps] = useState(true);
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const W = 860;
  const H = compact ? 430 : 520;
  const CX = W / 2;
  const CY = H / 2;

  const { nodes, hubs, edges, stats, activeDomains } = useMemo(() => {
    const map = new Map<string, { rawId?: string; name: string; norm: string; domain: DomainId; proficiency: string; source: string; status: NodeStatus; score: number }>();

    for (const sk of skills) {
      const name = sk.skill_name.trim();
      if (!name) continue;
      const norm = normalize(name);
      const p = (sk.proficiency || "beginner").toLowerCase();
      const status: NodeStatus = p === "advanced" || p === "expert" ? "mastered" : p === "intermediate" ? "intermediate" : "developing";
      map.set(norm, {
        rawId: sk.id,
        name,
        norm,
        domain: classifyDomain(name),
        proficiency: p,
        source: sk.source || "self",
        status,
        score: proficiencyScore(p, status),
      });
    }

    // Add resume-detected skills that aren't explicitly listed
    for (const rsk of resumeSkills) {
      const name = rsk.trim();
      if (!name) continue;
      const norm = normalize(name);
      if (!map.has(norm) && map.size < 28) {
        map.set(norm, {
          name,
          norm,
          domain: classifyDomain(name),
          proficiency: "detected",
          source: "resume",
          status: "resume",
          score: proficiencyScore("detected", "resume"),
        });
      }
    }

    const recommended = getRecommendedSkills(careerGoal);
    const missingForGoal = recommended.filter((r) => !map.has(normalize(r)));

    if (showGaps) {
      for (const gapName of missingForGoal.slice(0, 5)) {
        const norm = normalize(gapName);
        if (!map.has(norm)) {
          map.set(norm, {
            name: gapName,
            norm,
            domain: classifyDomain(gapName),
            proficiency: "missing",
            source: "goal_gap",
            status: "gap",
            score: 0,
          });
        }
      }
    }

    const allItems = Array.from(map.values());
    const byDomain = new Map<DomainId, typeof allItems>();
    for (const item of allItems) {
      const arr = byDomain.get(item.domain) || [];
      arr.push(item);
      byDomain.set(item.domain, arr);
    }

    const domainList = Array.from(byDomain.keys());
    const hubsOut: DomainHub[] = [];
    const nodesOut: GraphNode[] = [];
    const hubRadiusX = compact ? 150 : 172;
    const hubRadiusY = compact ? 102 : 118;

    domainList.forEach((domain, di) => {
      const group = byDomain.get(domain)!;
      const angle = (di / Math.max(domainList.length, 1)) * Math.PI * 2 - Math.PI / 2;
      const hx = domainList.length === 1 ? CX : CX + Math.cos(angle) * hubRadiusX;
      const hy = domainList.length === 1 ? CY - 45 : CY + Math.sin(angle) * hubRadiusY;

      const scoredItems = group.filter((g) => g.status !== "gap");
      const avgScore = scoredItems.length
        ? Math.round(scoredItems.reduce((acc, g) => acc + g.score, 0) / scoredItems.length)
        : 0;

      hubsOut.push({
        domain,
        meta: DOMAINS[domain],
        x: hx,
        y: hy,
        count: group.length,
        avgScore,
      });

      const nodeOrbitBase = domainList.length === 1 ? 140 : compact ? 92 : 112;
      const spread = group.length === 1 ? 0 : Math.min(Math.PI * 1.15, 0.72 * (group.length - 1));

      group.forEach((item, gi) => {
        let nx = hx;
        let ny = hy;
        if (domainList.length === 1) {
          const a = (gi / group.length) * Math.PI * 2 - Math.PI / 2;
          nx = CX + Math.cos(a) * nodeOrbitBase;
          ny = CY + Math.sin(a) * (nodeOrbitBase * 0.78);
        } else {
          const offset = group.length === 1 ? 0 : -spread / 2 + (gi / (group.length - 1)) * spread;
          const na = angle + offset;
          const stagger = group.length > 3 && gi % 2 === 1 ? 26 : 0;
          const dist = nodeOrbitBase + stagger;
          nx = Math.max(66, Math.min(W - 66, hx + Math.cos(na) * dist));
          ny = Math.max(52, Math.min(H - 52, hy + Math.sin(na) * (dist * 0.86)));
        }

        const r =
          item.status === "mastered" ? 23 :
          item.status === "intermediate" ? 20 :
          item.status === "resume" ? 18 :
          item.status === "developing" ? 17 : 16;

        nodesOut.push({
          id: `skill:${item.norm}`,
          rawId: item.rawId,
          name: item.name,
          norm: item.norm,
          domain: item.domain,
          proficiency: item.proficiency,
          source: item.source,
          status: item.status,
          score: item.score,
          x: nx,
          y: ny,
          r,
        });
      });
    });

    // Build light collision relaxation pass so labels never overlap badly
    for (let iter = 0; iter < 18; iter++) {
      for (let i = 0; i < nodesOut.length; i++) {
        for (let j = i + 1; j < nodesOut.length; j++) {
          const a = nodesOut[i];
          const b = nodesOut[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.01;
          const minDist = a.r + b.r + 42;
          if (dist < minDist) {
            const push = (minDist - dist) * 0.38;
            const ux = dx / dist;
            const uy = dy / dist;
            a.x = Math.max(66, Math.min(W - 66, a.x - ux * push));
            a.y = Math.max(52, Math.min(H - 52, a.y - uy * push));
            b.x = Math.max(66, Math.min(W - 66, b.x + ux * push));
            b.y = Math.max(52, Math.min(H - 52, b.y + uy * push));
          }
        }
      }
    }

    const byNorm = new Map(nodesOut.map((n) => [n.norm, n]));
    const edgesOut: GraphEdge[] = [];

    // Domain hub -> skill spokes
    for (const n of nodesOut) {
      edgesOut.push({
        id: `hub:${n.domain}->${n.id}`,
        from: `hub:${n.domain}`,
        to: n.id,
        kind: n.status === "gap" ? "gap" : "domain",
      });
    }

    // Cross-skill synergy / prerequisite edges
    const seenPairs = new Set<string>();
    for (const [aName, bName] of SKILL_RELATIONS) {
      const a = byNorm.get(aName);
      const b = byNorm.get(bName);
      if (!a || !b || a.id === b.id) continue;
      const key = [a.norm, b.norm].sort().join("|");
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      edgesOut.push({
        id: `syn:${key}`,
        from: a.id,
        to: b.id,
        kind: a.status === "gap" || b.status === "gap" ? "gap" : "synergy",
      });
    }

    const realNodes = nodesOut.filter((n) => n.status !== "gap");
    const synergyCount = edgesOut.filter((e) => e.kind === "synergy").length;
    const masteredCount = realNodes.filter((n) => n.status === "mastered").length;
    const verifiedCount = realNodes.filter((n) => n.source === "verified").length;
    const competencyIndex = realNodes.length
      ? Math.round(realNodes.reduce((acc, n) => acc + n.score, 0) / realNodes.length)
      : 0;
    const goalReadiness = recommended.length
      ? Math.round(((recommended.length - missingForGoal.length) / recommended.length) * 100)
      : 0;

    return {
      nodes: nodesOut,
      hubs: hubsOut,
      edges: edgesOut,
      activeDomains: domainList,
      stats: {
        totalSkills: realNodes.length,
        domains: domainList.length,
        synergyCount,
        masteredCount,
        verifiedCount,
        gapCount: missingForGoal.length,
        competencyIndex,
        goalReadiness,
      },
    };
  }, [skills, resumeSkills, careerGoal, showGaps, compact, CX, CY, H]);

  const focusedId = hoveredId || activeNodeId;
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const hubMap = useMemo(() => new Map(hubs.map((h) => [`hub:${h.domain}`, h])), [hubs]);

  const isNodeVisible = (n: GraphNode) => {
    if (selectedDomain !== "all" && n.domain !== selectedDomain) return false;
    if (statusFilter === "strong") return n.status === "mastered" || n.status === "intermediate";
    if (statusFilter === "developing") return n.status === "developing" || n.status === "resume";
    if (statusFilter === "gaps") return n.status === "gap";
    return true;
  };

  const neighborIds = useMemo(() => {
    if (!focusedId) return new Set<string>();
    const s = new Set<string>([focusedId]);
    for (const e of edges) {
      if (e.from === focusedId) s.add(e.to);
      if (e.to === focusedId) s.add(e.from);
    }
    return s;
  }, [focusedId, edges]);

  const selectedNode = activeNodeId ? nodeMap.get(activeNodeId) ?? null : null;
  const selectedConnections = useMemo(() => {
    if (!selectedNode) return [];
    const list: GraphNode[] = [];
    for (const e of edges) {
      if (e.kind === "domain") continue;
      if (e.from === selectedNode.id && nodeMap.has(e.to)) list.push(nodeMap.get(e.to)!);
      else if (e.to === selectedNode.id && nodeMap.has(e.from)) list.push(nodeMap.get(e.from)!);
    }
    return list;
  }, [selectedNode, edges, nodeMap]);

  const getCoord = (id: string) => {
    if (id === "core") return { x: CX, y: CY };
    const n = nodeMap.get(id);
    if (n) return { x: n.x, y: n.y };
    const h = hubMap.get(id);
    if (h) return { x: h.x, y: h.y };
    return { x: CX, y: CY };
  };

  const hasAnyRealSkills = skills.length > 0 || resumeSkills.length > 0;

  return (
    <div className="bg-white border border-[#DDD6C8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(18,38,32,0.04)]">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#EFEAE0] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-[#E3F2EE] border border-[#B7DEC9] flex items-center justify-center text-[#0F6B5B]">
              <Network className="w-4 h-4" />
            </span>
            <h3 className="text-[15px] font-semibold text-[#122620]">{title}</h3>
          </div>
          <p className="text-[12.5px] text-[#5C6E68] mt-1">
            {subtitle || `Connected competency map linking domains, proficiency tiers, cross-skill synergies${careerGoal ? `, and ${careerGoal} readiness gaps` : ""}.`}
          </p>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-center gap-2 text-[11.5px] shrink-0">
          <div className="px-3 py-1.5 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3] whitespace-nowrap flex items-center justify-between gap-1.5">
            <span className="text-[#6B7B75]">Index</span>
            <span className="font-bold text-[#122620]">{stats.competencyIndex}/100</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#E3F2EE] border border-[#C5E0D9] whitespace-nowrap flex items-center justify-between gap-1.5">
            <span className="text-[#0F6B5B]">Links</span>
            <span className="font-bold text-[#0B5D40]">{stats.synergyCount}</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#E3F4ED] border border-[#B7DEC9] whitespace-nowrap flex items-center justify-between gap-1.5">
            <span className="text-[#0B5D40]">Goal Match</span>
            <span className="font-bold text-[#0B5D40]">{stats.goalReadiness}%</span>
          </div>
          <button
            type="button"
            onClick={() => setShowGaps((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-medium whitespace-nowrap transition-colors ${
              showGaps
                ? "bg-[#FBEAEA] border-[#E8C5C5] text-[#962626]"
                : "bg-white border-[#DDD6C8] text-[#5C6E68] hover:bg-[#FAF8F4]"
            }`}
          >
            {showGaps ? "Showing Gaps" : "Show Gaps"} ({stats.gapCount})
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="px-5 py-2.5 bg-[#FAF8F4] border-b border-[#EFEAE0] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedDomain("all")}
            className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium border transition-colors ${
              selectedDomain === "all"
                ? "bg-[#122620] text-[#F4F1EA] border-[#122620]"
                : "bg-white text-[#3E524C] border-[#DDD6C8] hover:border-[#0F6B5B]"
            }`}
          >
            All Domains ({stats.domains})
          </button>
          {activeDomains.map((d) => {
            const meta = DOMAINS[d];
            const active = selectedDomain === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDomain(active ? "all" : d)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium border transition-colors"
                style={{
                  background: active ? meta.bg : "#FFFFFF",
                  borderColor: active ? meta.color : "#DDD6C8",
                  color: active ? meta.color : "#3E524C",
                }}
              >
                <span className="w-2 h-2 rounded-full" style={{ background: meta.color }} />
                {meta.short}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-[#DDD6C8] text-[11px]">
          {(
            [
              { id: "all", label: "All" },
              { id: "strong", label: "Strong" },
              { id: "developing", label: "Developing" },
              { id: "gaps", label: "Gaps" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-2 py-1 rounded-md font-medium transition-colors ${
                statusFilter === f.id ? "bg-[#E3F2EE] text-[#0F6B5B]" : "text-[#5C6E68] hover:text-[#122620]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Graph + Inspector */}
      <div className={`grid grid-cols-1 ${compact ? "" : "xl:grid-cols-[1fr_270px]"}`}>
        {/* SVG Connected Skill Map */}
        <div
          className="relative overflow-hidden"
          style={{
            background: "radial-gradient(#E5DFD3 1px, #FAF8F4 1px)",
            backgroundSize: "18px 18px",
          }}
        >
          {!hasAnyRealSkills && showGaps && (
            <div className="mx-4 mt-3 px-3.5 py-2 rounded-lg bg-white/90 border border-[#E5DFD3] text-[11.5px] text-[#4D5F59] flex items-center justify-between gap-2 shadow-xs">
              <span>
                Showing <strong className="text-[#122620]">{careerGoal || "target role"}</strong> readiness gaps — add verified skills or analyze your resume to illuminate your competency links.
              </span>
            </div>
          )}
          {!hasAnyRealSkills && !showGaps ? (
            <div className="py-16 text-center px-6">
              <Network className="w-8 h-8 text-[#9AA6A2] mx-auto mb-2" />
              <p className="text-[13.5px] font-medium text-[#122620]">No skills mapped yet</p>
              <p className="text-[12.5px] text-[#5C6E68] mt-1">Add technical skills or upload a resume to generate the competency graph.</p>
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className={`w-full block select-none ${compact ? "h-[360px]" : "h-[440px]"}`}
              role="img"
              aria-label="Connected Skill Intelligence and Competency Graph"
            >
              <defs>
                <filter id="cg-soft-shadow" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#122620" floodOpacity="0.10" />
                </filter>
              </defs>

              {/* Subtle concentric orbit rings for visual structure */}
              <circle cx={CX} cy={CY} r={120} fill="none" stroke="#E8E2D5" strokeWidth={1} strokeDasharray="3 5" />
              <circle cx={CX} cy={CY} r={220} fill="none" stroke="#EFEAE0" strokeWidth={1} strokeDasharray="3 6" />

              {/* Core -> Domain Hub spokes */}
              {hubs.map((h) => {
                const dim = selectedDomain !== "all" && selectedDomain !== h.domain;
                return (
                  <line
                    key={`core-${h.domain}`}
                    x1={CX}
                    y1={CY}
                    x2={h.x}
                    y2={h.y}
                    stroke={h.meta.color}
                    strokeWidth={dim ? 1 : 2}
                    strokeOpacity={dim ? 0.12 : 0.35}
                    strokeDasharray="4 4"
                  />
                );
              })}

              {/* Domain -> Skill & Synergy edges */}
              {edges.map((e) => {
                const p1 = getCoord(e.from);
                const p2 = getCoord(e.to);
                const n1 = nodeMap.get(e.from);
                const n2 = nodeMap.get(e.to);
                const vis = (!n1 || isNodeVisible(n1)) && (!n2 || isNodeVisible(n2));
                const highlighted = focusedId && (e.from === focusedId || e.to === focusedId);
                const dimmed = !vis || (focusedId && !highlighted);

                if (e.kind === "domain") {
                  return (
                    <line
                      key={e.id}
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={n2 ? DOMAINS[n2.domain].color : "#9AA6A2"}
                      strokeWidth={highlighted ? 2.2 : 1.25}
                      strokeOpacity={dimmed ? 0.08 : highlighted ? 0.75 : 0.32}
                    />
                  );
                }

                // Outward-sweeping Bezier curve for cross-skill synergy edges (never slices through center core or hubs)
                const mx = (p1.x + p2.x) / 2;
                const my = (p1.y + p2.y) / 2;
                const vx = mx - CX;
                const vy = my - CY;
                const vlen = Math.hypot(vx, vy);
                let qx: number;
                let qy: number;
                if (vlen < 36) {
                  // Antipodal nodes (e.g. top <-> bottom): curve perpendicular to chord so edge sweeps around center
                  const dx = p2.x - p1.x;
                  const dy = p2.y - p1.y;
                  const dlen = Math.hypot(dx, dy) || 1;
                  qx = mx + (-dy / dlen) * 95;
                  qy = my + (dx / dlen) * 95;
                } else {
                  const bend = 52;
                  qx = mx + (vx / vlen) * bend;
                  qy = my + (vy / vlen) * bend;
                }
                const d = `M ${p1.x} ${p1.y} Q ${qx} ${qy} ${p2.x} ${p2.y}`;

                return (
                  <path
                    key={e.id}
                    d={d}
                    fill="none"
                    stroke={e.kind === "gap" ? "#B43434" : "#0F6B5B"}
                    strokeWidth={highlighted ? 2.4 : 1.35}
                    strokeOpacity={dimmed ? 0.06 : highlighted ? 0.9 : 0.42}
                    strokeDasharray={e.kind === "gap" ? "4 3" : undefined}
                  />
                );
              })}

              {/* Center Student Core Node */}
              <g
                onClick={() => setActiveNodeId(null)}
                style={{ cursor: "pointer" }}
                filter="url(#cg-soft-shadow)"
              >
                <circle cx={CX} cy={CY} r={36} fill="#FFFFFF" stroke="#E5DFD3" strokeWidth={1.5} />
                <circle cx={CX} cy={CY} r={32} fill="none" stroke="#EFEAE0" strokeWidth={3.5} />
                {stats.competencyIndex > 0 && (
                  <circle
                    cx={CX}
                    cy={CY}
                    r={32}
                    fill="none"
                    stroke="#0F6B5B"
                    strokeWidth={3.5}
                    strokeDasharray={`${(stats.competencyIndex / 100) * 2 * Math.PI * 32} ${2 * Math.PI * 32}`}
                    strokeLinecap="round"
                    transform={`rotate(-90 ${CX} ${CY})`}
                  />
                )}
                <circle cx={CX} cy={CY} r={26} fill="#122620" />
                <text x={CX} y={CY - 1} textAnchor="middle" fill="#F4F1EA" fontSize="12" fontWeight="700">
                  {stats.competencyIndex}
                </text>
                <text x={CX} y={CY + 10} textAnchor="middle" fill="#B7DEC9" fontSize="7.5" fontWeight="600" letterSpacing="0.06em">
                  INDEX
                </text>
                {studentName && (
                  <g>
                    <rect x={CX - 34} y={CY + 39} width={68} height={17} rx={8.5} fill="#FFFFFF" stroke="#E5DFD3" strokeWidth={1} />
                    <text x={CX} y={CY + 50.5} textAnchor="middle" fill="#2A3B35" fontSize="9.5" fontWeight="600">
                      {studentName.split(" ")[0]}
                    </text>
                  </g>
                )}
              </g>

              {/* Domain Cluster Hubs */}
              {hubs.map((h) => {
                const dim = selectedDomain !== "all" && selectedDomain !== h.domain;
                return (
                  <g
                    key={`hub-node-${h.domain}`}
                    opacity={dim ? 0.25 : 1}
                    onClick={() => setSelectedDomain(selectedDomain === h.domain ? "all" : h.domain)}
                    style={{ cursor: "pointer" }}
                  >
                    <rect
                      x={h.x - 36}
                      y={h.y - 12}
                      width={72}
                      height={24}
                      rx={12}
                      fill={h.meta.bg}
                      stroke={h.meta.color}
                      strokeWidth={1.4}
                    />
                    <text
                      x={h.x}
                      y={h.y + 3.5}
                      textAnchor="middle"
                      fill={h.meta.color}
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      {h.meta.short}
                    </text>
                  </g>
                );
              })}

              {/* Skill Nodes with Proficiency Rings */}
              {nodes.map((n) => {
                const sm = statusMeta(n.status);
                const vis = isNodeVisible(n);
                const isActive = activeNodeId === n.id;
                const isFocused = focusedId === n.id;
                const inNeighbor = !focusedId || neighborIds.has(n.id);
                const opacity = !vis ? 0.14 : inNeighbor ? 1 : 0.26;
                const ringR = n.r + 3.5;
                const circ = 2 * Math.PI * ringR;
                const dash = (n.score / 100) * circ;
                const label = n.name.length > 14 ? `${n.name.slice(0, 12)}…` : n.name;

                return (
                  <g
                    key={n.id}
                    opacity={opacity}
                    style={{ cursor: "pointer", transition: "opacity 160ms ease" }}
                    onMouseEnter={() => setHoveredId(n.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => setActiveNodeId(isActive ? null : n.id)}
                  >
                    {/* Glow halo on hover/select */}
                    {(isActive || isFocused) && (
                      <circle cx={n.x} cy={n.y} r={n.r + 9} fill={sm.stroke} opacity={0.14} />
                    )}

                    {/* Proficiency outer ring */}
                    <circle
                      cx={n.x}
                      cy={n.y}
                      r={ringR}
                      fill="none"
                      stroke="#E2DCD0"
                      strokeWidth={2.5}
                      strokeDasharray={n.status === "gap" || n.status === "resume" ? "3 3" : undefined}
                    />
                    {n.score > 0 && (
                      <circle
                        cx={n.x}
                        cy={n.y}
                        r={ringR}
                        fill="none"
                        stroke={sm.stroke}
                        strokeWidth={2.8}
                        strokeLinecap="round"
                        strokeDasharray={`${dash} ${circ}`}
                        transform={`rotate(-90 ${n.x} ${n.y})`}
                      />
                    )}

                    {/* Core Node Circle */}
                    <circle
                      cx={n.x}
                      cy={n.y}
                      r={n.r}
                      fill={sm.fill}
                      stroke={sm.stroke}
                      strokeWidth={isActive ? 2.5 : 1.5}
                      strokeDasharray={n.status === "gap" ? "3 2" : undefined}
                    />

                    {/* Proficiency Percentage or Initial */}
                    <text
                      x={n.x}
                      y={n.y + 3.5}
                      textAnchor="middle"
                      fill={sm.text}
                      fontSize={n.r >= 20 ? "9.5" : "8.5"}
                      fontWeight="700"
                    >
                      {n.status === "gap" ? "GAP" : `${n.score}%`}
                    </text>

                    {/* Pill Label */}
                    <text
                      x={n.x}
                      y={n.y + ringR + 12}
                      textAnchor="middle"
                      fill="#122620"
                      fontSize="9.5"
                      fontWeight={isActive || isFocused ? "700" : "600"}
                    >
                      {label}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}

          {/* Legend Strip */}
          <div className="px-4 py-2 bg-white/90 border-t border-[#EFEAE0] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5C6E68]">
            {(["mastered", "intermediate", "developing", "resume", "gap"] as NodeStatus[]).map((st) => {
              if (st === "gap" && !showGaps) return null;
              const sm = statusMeta(st);
              return (
                <span key={st} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full border"
                    style={{ background: sm.fill, borderColor: sm.stroke }}
                  />
                  {sm.label}
                </span>
              );
            })}
            <span className="inline-flex items-center gap-1.5 ml-auto">
              <span className="w-4 border-t-2 border-[#0F6B5B]" /> Synergy link
            </span>
          </div>
        </div>

        {/* Right Intelligence Inspector (full mode) */}
        {!compact && (
          <div className="border-t xl:border-t-0 xl:border-l border-[#EFEAE0] bg-white p-4 flex flex-col gap-4">
            {selectedNode ? (
              <>
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold mb-1.5"
                        style={{
                          background: statusMeta(selectedNode.status).fill,
                          color: statusMeta(selectedNode.status).text,
                        }}
                      >
                        {statusMeta(selectedNode.status).label}
                      </span>
                      <h4 className="text-[15px] font-bold text-[#122620]">{selectedNode.name}</h4>
                      <p className="text-[11.5px] text-[#5C6E68]">{DOMAINS[selectedNode.domain].label}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveNodeId(null)}
                      className="text-[11px] text-[#6B7B75] hover:text-[#122620]"
                    >
                      Clear
                    </button>
                  </div>

                  {/* Competency Bar */}
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-[11.5px] mb-1">
                      <span className="text-[#5C6E68]">Competency</span>
                      <span className="font-bold text-[#122620]">{selectedNode.score}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EFEAE0] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${selectedNode.score}%`,
                          background: statusMeta(selectedNode.status).stroke,
                        }}
                      />
                    </div>
                  </div>

                  {/* Source badge */}
                  <div className="mt-3 flex items-center gap-1.5 text-[11.5px] text-[#3E524C] bg-[#FAF8F4] px-2.5 py-1.5 rounded-lg border border-[#E5DFD3]">
                    {selectedNode.source === "verified" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#1C8A43]" />
                    ) : selectedNode.source === "resume" ? (
                      <FileText className="w-3.5 h-3.5 text-[#2D5A7B]" />
                    ) : selectedNode.source === "goal_gap" ? (
                      <Target className="w-3.5 h-3.5 text-[#B43434]" />
                    ) : (
                      <Layers className="w-3.5 h-3.5 text-[#0F6B5B]" />
                    )}
                    <span className="capitalize">
                      Source: {selectedNode.source === "goal_gap" ? "Career goal gap" : selectedNode.source}
                    </span>
                  </div>
                </div>

                {/* Connected Skills */}
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7B75] mb-2">
                    Connected Skills ({selectedConnections.length})
                  </p>
                  {selectedConnections.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedConnections.map((cn) => {
                        const sm = statusMeta(cn.status);
                        return (
                          <button
                            key={cn.id}
                            type="button"
                            onClick={() => setActiveNodeId(cn.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] font-medium border hover:opacity-85 transition-opacity"
                            style={{ background: sm.fill, borderColor: sm.stroke, color: sm.text }}
                          >
                            {cn.name}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11.5px] text-[#6B7B75]">Standalone node in {DOMAINS[selectedNode.domain].short}.</p>
                  )}
                </div>

                {/* Actionable Insight */}
                <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DFD3] text-[11.5px] text-[#3E524C] leading-relaxed">
                  <div className="flex items-center gap-1.5 font-semibold text-[#122620] mb-1">
                    <Sparkles className="w-3.5 h-3.5 text-[#0F6B5B]" />
                    Intelligence Note
                  </div>
                  {selectedNode.status === "gap" ? (
                    <p>
                      Recommended for <strong>{careerGoal || "core placement readiness"}</strong>. Adding projects or practice here raises goal match directly.
                    </p>
                  ) : selectedNode.status === "resume" ? (
                    <p>
                      Detected inside uploaded resume text. Verify this skill in profile or assessments to increase the competency score.
                    </p>
                  ) : selectedNode.status === "mastered" ? (
                    <p>
                      Strong anchor skill. Leverage {selectedNode.name} to bridge adjacent competencies shown above.
                    </p>
                  ) : (
                    <p>
                      Active competency. Pair practice with connected nodes to move toward advanced proficiency.
                    </p>
                  )}
                </div>

                {onRemoveSkill && selectedNode.rawId && (
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveSkill(selectedNode.rawId!);
                      setActiveNodeId(null);
                    }}
                    className="mt-auto w-full px-3 py-1.5 rounded-lg border border-[#E8C5C5] text-[#962626] bg-[#FBEAEA] hover:bg-[#F6DCDC] text-[12px] font-medium transition-colors"
                  >
                    Remove {selectedNode.name}
                  </button>
                )}
              </>
            ) : (
              <>
                <div>
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#122620] mb-2">
                    <Info className="w-4 h-4 text-[#0F6B5B]" />
                    Competency Breakdown
                  </div>
                  <div className="space-y-2.5">
                    {hubs.map((h) => (
                      <button
                        key={h.domain}
                        type="button"
                        onClick={() => setSelectedDomain(selectedDomain === h.domain ? "all" : h.domain)}
                        className="w-full text-left group"
                      >
                        <div className="flex items-center justify-between text-[11.5px] mb-1">
                          <span className="font-medium text-[#122620] group-hover:text-[#0F6B5B]">{h.meta.short}</span>
                          <span className="text-[#5C6E68]">
                            {h.count} · {h.avgScore}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#EFEAE0] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${h.avgScore}%`, background: h.meta.color }}
                          />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-auto p-3 rounded-lg bg-[#E3F2EE] border border-[#C5E0D9] text-[11.5px] text-[#0B5D40] leading-relaxed">
                  <strong>Tip:</strong> Click any skill node in the graph to inspect proficiency, source verification, and connected synergy paths.
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
