import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  MessageSquare,
  GraduationCap,
  Lock,
  FileCheck2,
  Layers,
  ShieldCheck,
} from "lucide-react";
import { AuraLogo } from "./AuraLogo";
import { Reveal } from "./Reveal";
import { CHAPTERS, MonumentCanvas } from "./LandingPage";

interface WelcomePageProps {
  onOpenAuth: (mode: "login" | "register") => void;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function WelcomePage({ onOpenAuth }: WelcomePageProps) {
  const storyRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(0);
  const mouseRef = useRef({ x: 0, y: 0 });
  const [activeIdx, setActiveIdx] = useState(0);
  const [scrollPct, setScrollPct] = useState(0);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const update = () => {
      const el = storyRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = Math.max(1, el.offsetHeight - window.innerHeight);
      const scrolled = clamp(-rect.top / total, 0, 1);
      progressRef.current = scrolled;
      setScrollPct(scrolled);
      setActiveIdx(Math.min(CHAPTERS.length - 1, Math.floor(scrolled * CHAPTERS.length)));
    };
    const onMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      mouseRef.current = { x: nx, y: ny };
      setParallax({ x: nx, y: ny });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  const jumpToChapter = (idx: number) => {
    const el = storyRef.current;
    if (!el) return;
    const total = Math.max(1, el.offsetHeight - window.innerHeight);
    const target = el.offsetTop + (idx / Math.max(1, CHAPTERS.length - 1)) * total * 0.96;
    window.scrollTo({ top: target, behavior: "smooth" });
  };

  const chapter = CHAPTERS[activeIdx];
  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: "var(--bg-base)", color: "var(--text-primary)" }}
    >
      {/* ── TOP BAR ─────────────────────────────────────────────────────── */}
      <header
        className="sticky top-0 z-50 w-full backdrop-blur-md"
        style={{
          height: "var(--header-h)",
          background: "rgba(255, 255, 255, 0.90)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div className="max-w-7xl mx-auto h-full px-5 sm:px-8 lg:px-10 flex items-center justify-between gap-4">
          <AuraLogo size={30} withWordmark subtitle="Smart Learning & Placement" />

          <nav className="hidden md:flex items-center gap-7 text-[13.5px] font-medium" style={{ color: "var(--text-secondary)" }}>
            <a href="#how-it-works" className="hover:text-[#0F6B5B] transition-colors">
              How it works
            </a>
            <a href="#capabilities" className="hover:text-[#0F6B5B] transition-colors">
              Capabilities
            </a>
            <a href="#outcomes" className="hover:text-[#0F6B5B] transition-colors">
              Outcomes
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => onOpenAuth("login")}
              className="btn-ghost py-2 px-4 text-[13px]"
            >
              Sign in
            </button>
            <button
              onClick={() => onOpenAuth("register")}
              className="btn-primary py-2 px-4 text-[13px]"
            >
              Create account
            </button>
          </div>
        </div>
      </header>

      {/* ── INTERACTIVE 3D SCROLL MONUMENT ─────────────────────────────── */}
      <section ref={storyRef} className="relative h-[320vh] w-full">
        <div
          className="sticky top-[64px] h-[calc(100vh-64px)] w-full overflow-hidden flex items-center bg-grid-pattern"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div className="absolute inset-0">
            <MonumentCanvas progressRef={progressRef} mouseRef={mouseRef} />
          </div>

          {/* Crisp Porcelain Left Scrim */}
          <div
            className="absolute inset-y-0 left-0 w-full lg:w-[56%] pointer-events-none"
            style={{
              background:
                "linear-gradient(90deg, rgba(244,241,234,0.97) 0%, rgba(244,241,234,0.84) 56%, rgba(244,241,234,0) 100%)",
            }}
          />

          {/* Floating Glassmorphic 3D Telemetry Chips (Desktop) */}
          <div
            className="hidden lg:flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/85 backdrop-blur-md shadow-lg mono text-[11px] font-semibold text-[#122620] pointer-events-none absolute right-[13%] top-[22%]"
            style={{
              border: "1px solid #DDD6C8",
              transform: `translate(${-parallax.x * 16}px, ${-parallax.y * 12}px)`,
              transition: "transform 180ms ease-out",
            }}
          >
            <span className="w-2 h-2 rounded-full bg-[#0F6B5B]" />
            <span>{chapter.chipA}</span>
          </div>

          <div
            className="hidden lg:flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/85 backdrop-blur-md shadow-lg mono text-[11px] font-semibold text-[#122620] pointer-events-none absolute right-[8%] bottom-[24%]"
            style={{
              border: "1px solid #DDD6C8",
              transform: `translate(${parallax.x * 18}px, ${parallax.y * 14}px)`,
              transition: "transform 180ms ease-out",
            }}
          >
            <span className="w-2 h-2 rounded-full bg-[#B4690E]" />
            <span>{chapter.chipB}</span>
          </div>

          <div className="relative z-10 max-w-7xl mx-auto w-full px-6 lg:px-10 py-10 flex flex-col justify-between h-full">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-[12px] font-bold tracking-[0.12em] uppercase" style={{ color: "var(--text-muted)" }}>
                <span className="mono text-[#0F6B5B]">{chapter.num}</span>
                <span className="w-8 h-px bg-[#C9C4BA]" />
                <span>{chapter.eyebrow}</span>
              </div>

              <div className="hidden sm:flex items-center gap-1.5">
                {CHAPTERS.map((c, idx) => (
                  <button
                    key={c.num}
                    onClick={() => jumpToChapter(idx)}
                    aria-label={`Jump to chapter ${c.num}: ${c.eyebrow}`}
                    className="h-1.5 rounded-full transition-all duration-300 hover:opacity-80"
                    style={{
                      width: idx === activeIdx ? "34px" : "10px",
                      background: idx === activeIdx ? "#0F6B5B" : "#CFC7B8",
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="max-w-xl my-auto">
              <h1
                key={chapter.num}
                className="text-4xl sm:text-5xl lg:text-[58px] font-semibold leading-[1.04] tracking-[-0.034em] text-[#122620] animate-fade-in-up"
              >
                {chapter.title}
              </h1>
              <p
                key={`${chapter.num}-b`}
                className="mt-5 text-[16px] leading-[1.68] animate-fade-in"
                style={{ color: "var(--text-secondary)" }}
              >
                {chapter.body}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button onClick={() => onOpenAuth("register")} className="btn-primary">
                  <span>Get started</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <a href="#how-it-works" className="btn-ghost">
                  <span>See how it works</span>
                </a>
              </div>
            </div>

            <div className="flex items-end justify-between gap-4">
              <div>
                <div className="text-2xl sm:text-3xl font-bold tracking-tight text-[#122620]">
                  {chapter.metric}
                </div>
                <div className="text-[12.5px] font-medium mt-0.5" style={{ color: "var(--text-muted)" }}>
                  {chapter.metricLabel}
                </div>
              </div>

              <div className="flex items-center gap-2 text-[12.5px] font-medium" style={{ color: "var(--text-muted)" }}>
                {scrollPct < 0.92 ? (
                  <>
                    <span>Scroll &amp; tilt 3D view</span>
                    <ArrowDown className="w-3.5 h-3.5 animate-bounce text-[#0F6B5B]" />
                  </>
                ) : (
                  <span className="text-[#0F6B5B] font-semibold">Explore capabilities below</span>
                )}
              </div>
            </div>
          </div>

          <div className="hidden md:block absolute right-6 top-1/2 -translate-y-1/2 w-[3px] h-32 rounded-full bg-[#DDD8CF] overflow-hidden">
            <div
              className="w-full rounded-full transition-all duration-75"
              style={{
                height: `${Math.max(8, scrollPct * 100)}%`,
                background: "linear-gradient(180deg, #0F6B5B 0%, #B4690E 100%)",
              }}
            />
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ────────────────────────────────────────────────── */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 py-24">
        <Reveal>
          <div className="max-w-2xl mb-12">
            <div className="text-[12px] uppercase tracking-[0.12em] font-bold text-[#0F6B5B] mb-2.5">
              How It Works
            </div>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] text-[#122620]">
              Three quiet steps behind every interaction.
            </h2>
          </div>

          <div
            className="grid md:grid-cols-3 gap-px rounded-2xl overflow-hidden shadow-sm"
            style={{ background: "var(--border)", border: "1px solid var(--border)" }}
          >
            {[
              {
                num: "01",
                title: "Ask or initiate",
                desc: "Students query policies and placements; campus services submit operational requests through one unified entry point.",
              },
              {
                num: "02",
                title: "Verified in real time",
                desc: "Automated checks confirm permissions and intent before anything runs. Sensitive operations wait for reviewer sign-off.",
              },
              {
                num: "03",
                title: "Cited and recorded",
                desc: "Answers reference the exact source record. Every approved or prevented action is preserved in a verifiable history.",
              },
            ].map((step) => (
              <div key={step.num} className="p-8 bg-white transition-colors hover:bg-[#FCFBF8]">
                <span className="mono text-[12px] font-bold text-[#B4690E]">{step.num}</span>
                <h3 className="text-[18px] font-semibold text-[#122620] mt-3">{step.title}</h3>
                <p className="text-[14px] leading-relaxed mt-2.5" style={{ color: "var(--text-secondary)" }}>
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      {/* ── CAPABILITIES ────────────────────────────────────────────────── */}
      <section id="capabilities" className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 pb-20">
        <Reveal>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                icon: MessageSquare,
                title: "Cited Knowledge Q&A",
                desc: "Ask natural-language questions over regulations, syllabi, and campus FAQs with verbatim references attached.",
                tint: "#E3F2EE",
                color: "#0F6B5B",
              },
              {
                icon: GraduationCap,
                title: "Placement Eligibility",
                desc: "Match GPA and verified skills against hiring criteria and surface targeted courses to close missing gaps.",
                tint: "#FDF2DF",
                color: "#B4690E",
              },
              {
                icon: ShieldCheck,
                title: "Permission & Oversight",
                desc: "Enforce role boundaries, review elevated actions from one queue, and keep leadership informed with clean records.",
                tint: "#E3F4ED",
                color: "#0F7A54",
              },
            ].map((item) => (
              <div key={item.title} className="glass-panel p-7 rounded-2xl hover-card-glow">
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center mb-5"
                  style={{ background: item.tint, color: item.color }}
                >
                  <item.icon className="w-5 h-5" />
                </div>
                <h3 className="text-[16.5px] font-semibold text-[#122620]">{item.title}</h3>
                <p className="mt-2.5 text-[14px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      {/* ── STUDENT OUTCOMES BAND ───────────────────────────────────────── */}
      <section id="outcomes" className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 pb-20">
        <Reveal>
          <div
            className="rounded-2xl overflow-hidden grid lg:grid-cols-12 items-center shadow-lg"
            style={{ background: "#122620", color: "#F4F1EA" }}
          >
            <div className="lg:col-span-6 h-64 sm:h-80 lg:h-full min-h-[300px] overflow-hidden">
              <img
                src="/placement-editorial.jpg"
                alt="Editorial student desk representing placement readiness"
                className="w-full h-full object-cover transition-transform duration-700 hover:scale-[1.03]"
              />
            </div>
            <div className="lg:col-span-6 p-8 sm:p-12 space-y-5">
              <div className="text-[12px] uppercase tracking-[0.12em] font-bold text-[#6DD4AE]">
                Student Outcomes
              </div>
              <h2 className="text-3xl font-semibold tracking-[-0.025em] leading-[1.15] text-[#F4F1EA]">
                Clear placement readiness without guesswork.
              </h2>
              <p className="text-[15px] leading-relaxed text-[#B8C7C1]">
                Students see exactly where they stand against recruiting benchmarks, which skills are already satisfied, and which campus courses help them close the gap.
              </p>
              <a
                href="#capabilities"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-[13.5px] font-semibold transition-colors bg-[#F4F1EA] text-[#122620] hover:bg-white"
              >
                <span>Explore capabilities</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── ARCHITECTURAL CTA CARD ──────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 pb-24">
        <Reveal>
          <div
            className="rounded-2xl overflow-hidden bg-white p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8"
            style={{ border: "1px solid var(--border)" }}
          >
            <div className="space-y-4 max-w-xl">
              <div className="text-[12px] uppercase tracking-[0.12em] font-bold text-[#0F6B5B]">
                Built for Modern Campuses
              </div>
              <h2 className="text-3xl font-semibold tracking-[-0.025em] leading-[1.15] text-[#122620]">
                Ready to bring calm control to your campus?
              </h2>
              <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1 text-[13px] font-medium">
                <span className="inline-flex items-center gap-2" style={{ color: "var(--text-secondary)" }}>
                  <Lock className="w-4 h-4 text-[#0F6B5B]" /> Private local runtime
                </span>
                <span className="inline-flex items-center gap-2" style={{ color: "var(--text-secondary)" }}>
                  <FileCheck2 className="w-4 h-4 text-[#0F6B5B]" /> Verifiable records
                </span>
                <span className="inline-flex items-center gap-2" style={{ color: "var(--text-secondary)" }}>
                  <Layers className="w-4 h-4 text-[#0F6B5B]" /> Role-aware access
                </span>
              </div>
            </div>
            <div className="flex-shrink-0">
              <button onClick={() => onOpenAuth("register")} className="btn-primary px-7 py-3 text-[14px]">
                <span>Create account</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── FOOTER ──────────────────────────────────────────────────────── */}
      <footer className="w-full mt-auto bg-white" style={{ borderTop: "1px solid var(--border)" }}>
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <AuraLogo size={24} withWordmark />
            <p className="text-[12.5px] max-w-xs" style={{ color: "var(--text-muted)" }}>
              Verified campus knowledge, placement guidance, and governed access in one platform.
            </p>
          </div>
          <div className="flex items-center gap-5 text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
            <a href="#how-it-works" className="hover:text-[#0F6B5B] transition-colors">
              How it works
            </a>
            <a href="#capabilities" className="hover:text-[#0F6B5B] transition-colors">
              Capabilities
            </a>
            <a href="#outcomes" className="hover:text-[#0F6B5B] transition-colors">
              Outcomes
            </a>
            <span style={{ color: "var(--text-muted)" }}>© {new Date().getFullYear()} AMYPO Campus</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
