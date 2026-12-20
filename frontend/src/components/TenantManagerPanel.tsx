import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { Building2, Download, Plus, RefreshCw, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";

interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  domain: string | null;
  plan: string;
  max_students: number;
  is_active: boolean;
  usage: {
    students: number;
    faculty: number;
    agents: number;
    qa_queries: number;
    feedback_entries: number;
    quota_pct: number;
  };
}

interface CacheStats {
  entries: number;
  max_entries: number;
  hits: number;
  misses: number;
  hit_rate_pct: number;
}

interface FeedbackStats {
  total: number;
  thumbs_up: number;
  thumbs_down: number;
  satisfaction_pct: number;
  by_intent: { intent: string; up: number; down: number }[];
}

export function TenantManagerPanel() {
  const { operator } = useAuth();
  const isAdmin = operator?.role === "admin";
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [fbStats, setFbStats] = useState<FeedbackStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [domain, setDomain] = useState("");
  const [plan, setPlan] = useState<"starter" | "pro" | "enterprise">("pro");
  const [maxStudents, setMaxStudents] = useState(1000);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [tRes, fRes] = await Promise.allSettled([
        axios.get(getApiUrl("/api/v1/tenants/")),
        axios.get(getApiUrl("/api/v1/qa/feedback/stats")),
      ]);
      if (tRes.status === "fulfilled") {
        setTenants(tRes.value.data?.tenants || []);
        setCacheStats(tRes.value.data?.semantic_cache || null);
      }
      if (fRes.status === "fulfilled") {
        setFbStats(fRes.value.data || null);
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  if (!isAdmin) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setCreating(true);
    try {
      await axios.post(getApiUrl("/api/v1/tenants/"), {
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        domain: domain.trim().toLowerCase() || null,
        plan,
        max_students: Number(maxStudents) || 1000,
      });
      setName("");
      setSlug("");
      setDomain("");
      setBanner({ type: "ok", text: "New college tenant onboarded and isolated." });
      await load();
    } catch (err: any) {
      setBanner({ type: "err", text: err?.response?.data?.detail || "Unable to create college tenant." });
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (t: TenantRecord) => {
    setBanner(null);
    try {
      await axios.patch(getApiUrl(`/api/v1/tenants/${t.id}`), { is_active: !t.is_active });
      await load();
    } catch (err: any) {
      setBanner({ type: "err", text: err?.response?.data?.detail || "Update failed." });
    }
  };

  const handleExportFeedback = async () => {
    try {
      const res = await axios.get(getApiUrl("/api/v1/qa/feedback/export-jsonl?rating=up"), {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = "amypo_qa_finetune.jsonl";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setBanner({ type: "err", text: "Unable to export fine-tuning JSONL." });
    }
  };

  return (
    <section
      className="rounded-2xl p-6 space-y-6"
      style={{ background: "#FFFFFF", border: "1px solid var(--border)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[16px] font-semibold text-[#122620]">
            <Building2 className="w-4 h-4 text-[#0F6B5B]" />
            <span>Multi-College SaaS &amp; AI Fine-Tuning Hub</span>
          </div>
          <p className="text-[12.5px] mt-0.5 text-[#5E706A]">
            Onboard isolated college tenants, monitor semantic cache hit rate, and export verified feedback for LoRA fine-tuning.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportFeedback}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#E3F2EE] text-[#0F6B5B] hover:bg-[#D2EAE3] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export LoRA JSONL</span>
          </button>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold border border-[#DDD6C8] text-[#122620] hover:bg-[#F4F1EA] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className="px-3.5 py-2.5 rounded-lg text-[12.5px] font-medium"
          style={{
            background: banner.type === "err" ? "#FBEAEA" : "#E3F4ED",
            border: `1px solid ${banner.type === "err" ? "#EBC2C2" : "#B7DEC9"}`,
            color: banner.type === "err" ? "#962626" : "#0B5D40",
          }}
        >
          {banner.text}
        </div>
      )}

      {/* Live SaaS & Flywheel KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl p-3.5 bg-[#FAF8F4] border border-[#E6E0D4]">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5E706A]">Colleges Onboarded</div>
          <div className="text-[22px] font-bold text-[#122620] mt-1">{tenants.length}</div>
        </div>
        <div className="rounded-xl p-3.5 bg-[#FAF8F4] border border-[#E6E0D4]">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5E706A]">Cache Hit Rate</div>
          <div className="text-[22px] font-bold text-[#0F6B5B] mt-1">
            {cacheStats ? `${cacheStats.hit_rate_pct}%` : "0%"}
          </div>
          <div className="text-[11px] text-[#6A7A74]">{cacheStats?.entries ?? 0} cached replies</div>
        </div>
        <div className="rounded-xl p-3.5 bg-[#FAF8F4] border border-[#E6E0D4]">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5E706A] flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-[#B4690E]" />
            AI Satisfaction
          </div>
          <div className="text-[22px] font-bold text-[#122620] mt-1">
            {fbStats ? `${fbStats.satisfaction_pct}%` : "—"}
          </div>
          <div className="text-[11px] text-[#6A7A74] flex items-center gap-2 mt-0.5">
            <span className="inline-flex items-center gap-0.5"><ThumbsUp className="w-3 h-3 text-[#0F6B5B]" /> {fbStats?.thumbs_up ?? 0}</span>
            <span className="inline-flex items-center gap-0.5"><ThumbsDown className="w-3 h-3 text-[#B43434]" /> {fbStats?.thumbs_down ?? 0}</span>
          </div>
        </div>
        <div className="rounded-xl p-3.5 bg-[#FAF8F4] border border-[#E6E0D4]">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5E706A]">Total Q&amp;A Volume</div>
          <div className="text-[22px] font-bold text-[#122620] mt-1">
            {tenants.reduce((acc, t) => acc + (t.usage?.qa_queries || 0), 0)}
          </div>
        </div>
      </div>

      {/* Onboard New College Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl p-4 bg-[#FAF8F4] border border-[#E6E0D4] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end"
      >
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-[#5E706A] mb-1">College Name</label>
          <input
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!slug) {
                setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32));
              }
            }}
            placeholder="Sri Eshwar College of Engineering"
            className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white text-[12.5px]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#5E706A] mb-1">Tenant Slug</label>
          <input
            required
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="sece-campus"
            className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white text-[12.5px] mono"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#5E706A] mb-1">Domain</label>
          <input
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="sece.ac.in"
            className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] bg-white text-[12.5px]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#5E706A] mb-1">Plan / Quota</label>
          <div className="flex gap-1.5">
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value as "starter" | "pro" | "enterprise")}
              className="w-1/2 px-2 py-2 rounded-lg border border-[#DDD6C8] bg-white text-[12px]"
            >
              <option value="starter">Starter</option>
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
            </select>
            <input
              type="number"
              min={10}
              value={maxStudents}
              onChange={(e) => setMaxStudents(Number(e.target.value))}
              className="w-1/2 px-2 py-2 rounded-lg border border-[#DDD6C8] bg-white text-[12px]"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-semibold bg-[#122620] text-[#F4F1EA] hover:bg-[#1B3A30] transition-colors disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{creating ? "Adding…" : "Add college"}</span>
        </button>
      </form>

      {/* Tenants Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-[#E6E0D4] text-[11px] uppercase tracking-wide text-[#5E706A]">
              <th className="py-2 pr-4">College</th>
              <th className="py-2 pr-4">Slug</th>
              <th className="py-2 pr-4">Plan</th>
              <th className="py-2 pr-4">Students / Quota</th>
              <th className="py-2 pr-4">Faculty</th>
              <th className="py-2 pr-4">Queries</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {tenants.map((t) => (
              <tr key={t.id} className="border-b border-[#F1ECE3] last:border-0">
                <td className="py-2.5 pr-4 font-semibold text-[#122620]">
                  {t.name}
                  {t.domain && <div className="text-[11px] font-normal text-[#6A7A74]">{t.domain}</div>}
                </td>
                <td className="py-2.5 pr-4 mono text-[11.5px] text-[#3E524C]">{t.slug}</td>
                <td className="py-2.5 pr-4 capitalize">{t.plan}</td>
                <td className="py-2.5 pr-4">
                  {t.usage.students} / {t.max_students} <span className="text-[11px] text-[#6A7A74]">({t.usage.quota_pct}%)</span>
                </td>
                <td className="py-2.5 pr-4">{t.usage.faculty}</td>
                <td className="py-2.5 pr-4">{t.usage.qa_queries}</td>
                <td className="py-2.5 pr-4">
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{
                      background: t.is_active ? "#E3F4ED" : "#FBEAEA",
                      color: t.is_active ? "#0B5D40" : "#962626",
                    }}
                  >
                    {t.is_active ? "Active" : "Suspended"}
                  </span>
                </td>
                <td className="py-2.5 text-right">
                  {t.id !== "amypo-default" ? (
                    <button
                      type="button"
                      onClick={() => toggleActive(t)}
                      className="text-[11.5px] font-semibold px-2.5 py-1 rounded-md border border-[#DDD6C8] hover:bg-[#F4F1EA]"
                    >
                      {t.is_active ? "Suspend" : "Activate"}
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#8A9993]">Primary</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
