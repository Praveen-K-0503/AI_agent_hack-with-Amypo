import { useRef } from "react";
import {
  ArrowRight,
  ShieldCheck,
  MessageSquare,
  GraduationCap,
  Lock,
  FileCheck2,
  Layers,
  CheckCircle2,
} from "lucide-react";
import { AuraLogo } from "./AuraLogo";
import { Reveal } from "./Reveal";
import { MonumentCanvas } from "./LandingPage";

interface WelcomePageProps {
  onOpenAuth: (mode: "login" | "register") => void;
}

export function WelcomePage({ onOpenAuth }: WelcomePageProps) {
  const heroProgressRef = useRef(0.35);
  const heroMouseRef = useRef({ x: 0, y: 0 });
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

      {/* ── SPLIT EDITORIAL HERO ────────────────────────────────────────── */}
      <section className="relative w-full overflow-hidden bg-grid-pattern" style={{ borderBottom: "1px solid var(--border)" }}>
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-center">
          {/* Left copy */}
          <div className="lg:col-span-6 space-y-6 animate-fade-in-up">
            <div
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[11.5px] font-semibold tracking-[0.06em] uppercase bg-white"
              style={{ border: "1px solid var(--border)", color: "#0F6B5B" }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#0F6B5B]" />
              <span>Private Campus Intelligence</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[58px] font-semibold leading-[1.05] tracking-[-0.032em] text-[#122620]">
              Guidance you can cite. Control you can trust.
            </h1>

            <p
              className="text-[16.5px] leading-[1.68] max-w-xl"
              style={{ color: "var(--text-secondary)" }}
            >
              One calm workspace where students and staff get verified academic and
              placement answers, while every automated action stays governed,
              reviewable, and inside your own network.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={() => onOpenAuth("register")}
                className="btn-primary px-6 py-3 text-[14px]"
              >
                <span>Get started</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#how-it-works"
                className="btn-ghost px-6 py-3 text-[14px]"
              >
                <span>See how it works</span>
              </a>
            </div>

            <div
              className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-5 text-[12.5px] font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F6B5B]" />
                On-premise deployment
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F6B5B]" />
                Source-backed answers
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F6B5B]" />
                Role-based oversight
              </span>
            </div>
          </div>

          {/* Right interactive 3D architectural sculpture */}
          <div className="lg:col-span-6 relative animate-fade-in">
            <div
              className="rounded-2xl overflow-hidden shadow-2xl bg-grid-pattern relative aspect-[4/3]"
              style={{
                background: "var(--bg-base)",
                border: "1px solid var(--border)",
                boxShadow: "0 28px 60px -24px rgba(18,38,32,0.22)",
              }}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
                const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
                heroMouseRef.current = { x: nx, y: ny };
                heroProgressRef.current = Math.min(1, Math.max(0, 0.25 + (nx + 1) * 0.25));
              }}
              onMouseLeave={() => {
                heroMouseRef.current = { x: 0, y: 0 };
                heroProgressRef.current = 0.35;
              }}
            >
              <MonumentCanvas progressRef={heroProgressRef} mouseRef={heroMouseRef} />
            </div>

            {/* Subtle floating accent chip */}
            <div
              className="hidden sm:flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white shadow-lg absolute -bottom-5 -left-5 animate-float-slow"
              style={{ border: "1px solid var(--border)" }}
            >
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center"
                style={{ background: "#E3F2EE", color: "#0F6B5B" }}
              >
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[12px] font-semibold text-[#122620]">
                  Every request verified
                </div>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Before reaching campus records
                </div>
              </div>
            </div>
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
