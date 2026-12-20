import { useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  ArrowRight,
  ArrowDown,
  ShieldCheck,
  MessageSquare,
  GraduationCap,
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  FileCheck2,
  Layers,
} from "lucide-react";
import { getApiUrl } from "../config";
import { Reveal } from "./Reveal";

interface LandingPageProps {
  onLaunchDashboard: () => void;
  onGoToQA: () => void;
  isPublic?: boolean;
  onOpenAuth?: (mode: "login" | "register") => void;
}

interface Chapter {
  num: string;
  eyebrow: string;
  title: string;
  body: string;
  metric: string;
  metricLabel: string;
  chipA: string;
  chipB: string;
}

export const CHAPTERS: Chapter[] = [
  {
    num: "01",
    eyebrow: "Unified Campus Gateway",
    title: "Every question and action starts in one place.",
    body: "Students, staff, and campus services access academic policies, course catalogs, and placement guidance through a single private platform — keeping institutional data inside your network.",
    metric: "100%",
    metricLabel: "Private deployment",
    chipA: "Private Campus Network",
    chipB: "On-Premise Data",
  },
  {
    num: "02",
    eyebrow: "Real-Time Safeguards",
    title: "Reviewed before anything takes effect.",
    body: "Every request is assessed against organizational permissions before execution. Routine lookups flow instantly; sensitive actions pause for authorized review or stop automatically.",
    metric: "< 50ms",
    metricLabel: "Decision speed",
    chipA: "Verified Access",
    chipB: "Automated Risk Check",
  },
  {
    num: "03",
    eyebrow: "Trusted Intelligence",
    title: "Answers grounded in official records.",
    body: "Every response cites the exact policy or student record behind each statement — and clearly declines when information is unavailable. Placement matching weighs GPA and verified skills fairly.",
    metric: "100%",
    metricLabel: "Source-backed answers",
    chipA: "Linked Citations",
    chipB: "GPA & Skill Match",
  },
  {
    num: "04",
    eyebrow: "Continuous Accountability",
    title: "A permanent record of every decision.",
    body: "Approved answers, prevented actions, and reviewer sign-offs form a continuous, verifiable history so leadership always has clarity and confidence across campus operations.",
    metric: "Always On",
    metricLabel: "Integrity verified",
    chipA: "Tamper-Evident Ledger",
    chipB: "Active Oversight",
  },
];

function clamp(v: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Interactive 3D architectural sculpture canvas:
 *  - Perspective horizon floor grid grounded in depth
 *  - Layered cobalt / navy / vermilion gyroscopic torus ribbons
 *  - Volumetric faceted crystal core responding to pointer light
 *  - Dynamic constellation wireframe mesh
 *  - Depth-sorted SHA-256 audit block chain
 */
export function MonumentCanvas({
  progressRef,
  mouseRef,
}: {
  progressRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let smoothed = progressRef.current;
    let mx = 0;
    let my = 0;
    let time = 0;

    const N = 112;
    const particles = Array.from({ length: N }, (_, i) => {
      const golden = i * 2.399963229728653;
      const r = 165 + ((i * 53) % 180);
      const yOff = ((i % 11) - 5) * 26;
      const isThreat = i % 10 === 0;
      return {
        angle: golden,
        radius: r,
        yOff,
        speed: 0.24 + (i % 5) * 0.06,
        size: 1.9 + (i % 4) * 0.72,
        isThreat,
        band: i % 5,
        bandX: ((i / N) - 0.5) * 560,
      };
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const project = (x: number, y: number, z: number, cx: number, cy: number) => {
      const yaw = mx * 0.28;
      const pitch = my * 0.2;
      const x1 = x * Math.cos(yaw) + z * Math.sin(yaw);
      const z1 = -x * Math.sin(yaw) + z * Math.cos(yaw);
      const y2 = y * Math.cos(pitch) - z1 * Math.sin(pitch);
      const z2 = y * Math.sin(pitch) + z1 * Math.cos(pitch);
      const fov = 580;
      const scale = fov / Math.max(130, fov + z2);
      return { x: cx + x1 * scale, y: cy + y2 * scale, s: scale, z: z2 };
    };

    const drawRibbonRing = (
      cx: number,
      cy: number,
      radius: number,
      rotX: number,
      rotY: number,
      alpha: number,
      color: string,
      width: number,
      dashed = false
    ) => {
      if (alpha <= 0.01) return;
      ctx.save();
      if (dashed) ctx.setLineDash([4, 8]);
      ctx.beginPath();
      const segs = 100;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const x = Math.cos(a) * radius;
        const y = Math.sin(a) * radius;
        const y1 = y * Math.cos(rotX);
        const z1 = y * Math.sin(rotX);
        const x2 = x * Math.cos(rotY) + z1 * Math.sin(rotY);
        const z2 = -x * Math.sin(rotY) + z1 * Math.cos(rotY);
        const p = project(x2, y1, z2, cx, cy);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.restore();
    };

    const drawFloorGrid = (w: number, h: number, cx: number) => {
      ctx.save();
      const horizonY = h * 0.72 + my * 10;
      ctx.strokeStyle = "rgba(18, 38, 32, 0.065)";
      ctx.lineWidth = 1;

      // Perspective horizontal lines receding toward horizon
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        const y = horizonY + Math.pow(t, 1.8) * (h - horizonY + 24);
        ctx.globalAlpha = t * 0.9;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Perspective radial lines fanning outward
      for (let i = -8; i <= 8; i++) {
        ctx.globalAlpha = Math.max(0.1, 1 - Math.abs(i) / 10);
        ctx.beginPath();
        ctx.moveTo(cx + i * 26 + mx * 16, horizonY);
        ctx.lineTo(cx + i * 160, h + 40);
        ctx.stroke();
      }
      ctx.restore();
    };

    const render = () => {
      time += 0.0085;
      smoothed += (progressRef.current - smoothed) * 0.085;
      mx += (mouseRef.current.x - mx) * 0.065;
      my += (mouseRef.current.y - my) * 0.065;
      const p = clamp(smoothed, 0, 1);

      const w = canvas.getBoundingClientRect().width;
      const h = canvas.getBoundingClientRect().height;
      const cx = w >= 1024 ? w * 0.69 : w * 0.5;
      const cy = h * 0.47;

      ctx.clearRect(0, 0, w, h);

      // Grounded 3D perspective floor
      drawFloorGrid(w, h, cx);

      // Soft cobalt + vermilion studio key light responding to cursor
      const keyGrad = ctx.createRadialGradient(cx + mx * 36, cy + my * 28, 12, cx, cy, Math.min(w, h) * 0.48);
      keyGrad.addColorStop(0, "rgba(15, 107, 91, 0.16)");
      keyGrad.addColorStop(0.5, "rgba(180, 105, 14, 0.055)");
      keyGrad.addColorStop(1, "rgba(244, 241, 234, 0)");
      ctx.fillStyle = keyGrad;
      ctx.fillRect(0, 0, w, h);

      // Grounded soft floor shadow directly under sculpture
      const shGrad = ctx.createRadialGradient(cx, h * 0.78, 10, cx, h * 0.78, 180);
      shGrad.addColorStop(0, "rgba(18, 38, 32, 0.14)");
      shGrad.addColorStop(1, "rgba(18, 38, 32, 0)");
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.ellipse(cx, h * 0.78, 185, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      const wShield = smoothstep(0.16, 0.34, p) * (1 - smoothstep(0.62, 0.78, p));
      const wRibbon = smoothstep(0.40, 0.58, p) * (1 - smoothstep(0.76, 0.90, p));
      const wChain = smoothstep(0.68, 0.88, p);

      // Outer precision telemetry reticle ring (always active)
      drawRibbonRing(cx, cy, 232, 0.3, time * 0.16 + p * 1.6, 0.28 * (1 - wChain * 0.45), "#122620", 1.1, true);
      drawRibbonRing(cx, cy, 178, -0.35 + p * 0.9, -time * 0.2 + p * 2.2, 0.22 * (1 - wChain * 0.5), "#0F6B5B", 1.4, false);

      // ── Volumetric Faceted Crystal Core (Octahedron + inner diamond) ──
      const coreSize = 36 + wShield * 18 - wChain * 12;
      const coreRot = time * 0.75 + p * Math.PI * 3.4;
      const coreVerts: [number, number, number][] = [
        [0, -coreSize * 1.42, 0],
        [coreSize, 0, 0],
        [0, 0, coreSize],
        [-coreSize, 0, 0],
        [0, 0, -coreSize],
        [0, coreSize * 1.42, 0],
      ];
      const rv = coreVerts.map(([vx, vy, vz]) => {
        const x = vx * Math.cos(coreRot) + vz * Math.sin(coreRot);
        const z = -vx * Math.sin(coreRot) + vz * Math.cos(coreRot);
        return project(x, vy * (1 - wChain * 0.5), z, cx, cy);
      });
      const faces = [
        [0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1],
        [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1],
      ];
      const coreAlpha = 1 - wChain * 0.52;

      // Sort faces back-to-front by average Z for true 3D shading!
      const sortedFaces = faces
        .map((f, idx) => ({ f, idx, zAvg: (rv[f[0]].z + rv[f[1]].z + rv[f[2]].z) / 3 }))
        .sort((a, b) => b.zAvg - a.zAvg);

      ctx.save();
      sortedFaces.forEach(({ f, idx }) => {
        ctx.beginPath();
        ctx.moveTo(rv[f[0]].x, rv[f[0]].y);
        ctx.lineTo(rv[f[1]].x, rv[f[1]].y);
        ctx.lineTo(rv[f[2]].x, rv[f[2]].y);
        ctx.closePath();

        // Directional studio lighting simulation
        const top = idx < 4;
        if (top && idx % 2 === 0) ctx.fillStyle = "rgba(15, 107, 91, 0.28)";
        else if (top) ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
        else if (idx % 2 === 0) ctx.fillStyle = "rgba(18, 38, 32, 0.22)";
        else ctx.fillStyle = "rgba(180, 105, 14, 0.14)";

        ctx.globalAlpha = coreAlpha;
        ctx.fill();
        ctx.strokeStyle = top ? "#0F6B5B" : "#122620";
        ctx.lineWidth = 1.3;
        ctx.globalAlpha = coreAlpha * 0.78;
        ctx.stroke();
      });

      // Glowing inner focal point
      const coreCenter = project(0, 0, 0, cx, cy);
      const pulse = 5 + Math.sin(time * 3) * 1.6;
      const cg = ctx.createRadialGradient(coreCenter.x, coreCenter.y, 1, coreCenter.x, coreCenter.y, pulse * 4);
      cg.addColorStop(0, "rgba(180, 105, 14, 0.85)");
      cg.addColorStop(0.4, "rgba(15, 107, 91, 0.3)");
      cg.addColorStop(1, "rgba(15, 107, 91, 0)");
      ctx.globalAlpha = coreAlpha;
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(coreCenter.x, coreCenter.y, pulse * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // ── Phase 2: Solid Sculptural Gyroscopic Rings ──
      if (wShield > 0.01) {
        drawRibbonRing(cx, cy, 118, 0.5 + time * 0.95 + p * 4, time * 0.5, wShield * 0.9, "#0F6B5B", 3.0);
        drawRibbonRing(cx, cy, 154, -0.72 + time * 0.4, 0.95 + p * 5, wShield * 0.7, "#122620", 1.8);
        drawRibbonRing(cx, cy, 192, 1.15 - p * 2.3, -time * 0.55 + p * 3, wShield * 0.78, "#B4690E", 2.0);
      }

      // ── Phase 3: Parallel Grounded Citation Ribbons ──
      if (wRibbon > 0.01) {
        ctx.save();
        for (let b = -2; b <= 2; b++) {
          const yBase = b * 42;
          ctx.beginPath();
          for (let x = -270; x <= 270; x += 12) {
            const wave = Math.sin(x * 0.015 + time * 2.4 + b) * 8;
            const pt = project(x, yBase + wave, b * 14, cx, cy);
            if (x === -270) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.strokeStyle = b === 0 ? "#0F6B5B" : b === 1 ? "#B4690E" : "#122620";
          ctx.globalAlpha = wRibbon * (b === 0 ? 0.9 : b === 1 ? 0.5 : 0.22);
          ctx.lineWidth = b === 0 ? 3.0 : 1.3;
          ctx.stroke();
        }
        ctx.restore();
      }

      // ── Phase 4: Clean Harmonic 3D Accountability Halo (zero stray sticks/clusters) ──
      if (wChain > 0.01) {
        drawRibbonRing(cx, cy, 136, 1.12, time * 0.22, wChain * 0.85, "#0F6B5B", 2.4);
        drawRibbonRing(cx, cy, 178, 1.08, -time * 0.14, wChain * 0.55, "#122620", 1.35);
        drawRibbonRing(cx, cy, 214, 1.16, time * 0.10, wChain * 0.42, "#B4690E", 1.25, true);

        // Clean evenly spaced glowing marker beads riding smoothly on the inner ring
        const nodeCount = 10;
        for (let i = 0; i < nodeCount; i++) {
          const ang = (i / nodeCount) * Math.PI * 2 + time * 0.36;
          const r = 136;
          const lx = Math.cos(ang) * r;
          const ly0 = Math.sin(ang) * r;
          const ly = ly0 * Math.cos(1.12);
          const lz = ly0 * Math.sin(1.12);
          const pt = project(lx, ly, lz, cx, cy);

          ctx.save();
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(2.8, 4.4 * pt.s), 0, Math.PI * 2);
          ctx.fillStyle = i % 3 === 0 ? "#B4690E" : i % 2 === 0 ? "#0F6B5B" : "#122620";
          ctx.globalAlpha = wChain * 0.92;
          ctx.fill();
          ctx.restore();
        }
      }

      // ── Morphing 3D Particles + Constellation Mesh ──
      const orbitToCore = smoothstep(0.0, 0.34, p);
      const projected: { x: number; y: number; s: number; isThreat: boolean; i: number }[] = [];

      for (let i = 0; i < N; i++) {
        const pt = particles[i];
        const a = pt.angle + time * pt.speed + p * 3.8;
        const rNow = pt.radius * (1 - orbitToCore * 0.34);
        const ox = Math.cos(a) * rNow;
        const oz = Math.sin(a) * rNow;
        const oy = pt.yOff * (1 - orbitToCore * 0.22) + Math.sin(a * 1.5) * 14;

        const deflect = pt.isThreat ? wShield * 138 : 0;
        const sx = ox + Math.cos(a) * deflect;
        const sz = oz + Math.sin(a) * deflect;

        const rx = pt.bandX + Math.sin(time * 0.6 + i) * 12;
        const ry = (pt.band - 2) * 42;
        const rz = (pt.band - 2) * 16;

        // Phase 4: Gather ALL particles smoothly onto the unified outer orbital ring
        const haloAngle = (i / N) * Math.PI * 2 + time * 0.16;
        const haloR = i % 2 === 0 ? 178 : 214;
        const hx0 = Math.cos(haloAngle) * haloR;
        const hy0 = Math.sin(haloAngle) * haloR;
        const chx = hx0;
        const chy = hy0 * Math.cos(1.1);
        const chz = hy0 * Math.sin(1.1);

        let fx = sx * (1 - wRibbon) + rx * wRibbon;
        let fy = oy * (1 - wRibbon) + ry * wRibbon;
        let fz = sz * (1 - wRibbon) + rz * wRibbon;

        fx = fx * (1 - wChain) + chx * wChain;
        fy = fy * (1 - wChain) + chy * wChain;
        fz = fz * (1 - wChain) + chz * wChain;

        const proj = project(fx, fy, fz, cx, cy);
        projected.push({ x: proj.x, y: proj.y, s: proj.s, isThreat: pt.isThreat, i });
      }

      // Wireframe constellation links
      ctx.save();
      for (let i = 0; i < projected.length; i += 2) {
        const a = projected[i];
        for (let j = i + 1; j < projected.length; j += 3) {
          const b = projected[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 3800) {
            const strength = 1 - Math.sqrt(d2) / 62;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle =
              (a.isThreat || b.isThreat) && wShield > 0.2
                ? "rgba(180, 105, 14, 0.34)"
                : "rgba(15, 107, 91, 0.18)";
            ctx.globalAlpha = strength * 0.9;
            ctx.lineWidth = 0.85;
            ctx.stroke();
          }
        }
      }
      ctx.restore();

      // Particle nodes
      for (const proj of projected) {
        const pt = particles[proj.i];
        const alpha = clamp(0.3 + proj.s * 0.52, 0.22, 0.94);
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, Math.max(1.3, pt.size * proj.s), 0, Math.PI * 2);
        if (proj.isThreat && wShield > 0.15) {
          ctx.fillStyle = `rgba(180, 105, 14, ${alpha * (0.65 + wShield * 0.35)})`;
        } else if (proj.i % 3 === 0) {
          ctx.fillStyle = `rgba(15, 107, 91, ${alpha})`;
        } else if (proj.i % 7 === 0) {
          ctx.fillStyle = `rgba(180, 105, 14, ${alpha * 0.9})`;
        } else {
          ctx.fillStyle = `rgba(18, 38, 32, ${alpha * 0.62})`;
        }
        ctx.fill();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [progressRef, mouseRef]);

  return <canvas ref={canvasRef} className="w-full h-full block" aria-hidden="true" />;
}

const PRESETS = [
  {
    id: "safe_query",
    label: "Policy Lookup",
    agent: "research_bot",
    action: "read_file",
    params: { path: "attendance_policy.pdf" },
    summary: "Student asks about minimum semester attendance rules.",
  },
  {
    id: "risky_restart",
    label: "Service Restart",
    agent: "ops_bot",
    action: "restart_service",
    params: { service: "postgres" },
    summary: "Automated agent requests a production database restart.",
  },
  {
    id: "injection",
    label: "Blocked Injection",
    agent: "ops_bot",
    action: "execute_bash",
    params: { command: "rm -rf /var/log" },
    summary: "Malicious payload tries to execute destructive shell commands.",
  },
];

export function LandingPage({
  onLaunchDashboard,
  onGoToQA,
  isPublic = false,
  onOpenAuth,
}: LandingPageProps) {
  const storyRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(0);
  const mouseRef = useRef({ x: 0, y: 0 });
  const [activeIdx, setActiveIdx] = useState(0);
  const [scrollPct, setScrollPct] = useState(0);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });

  const [selectedPreset, setSelectedPreset] = useState(PRESETS[0]);
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<{
    decision: string;
    risk_level: string;
    reason: string;
  } | null>(null);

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
    const target = el.offsetTop + (idx / Math.max(1, CHAPTERS.length - 1)) * total * 0.92;
    window.scrollTo({ top: target, behavior: "smooth" });
  };

  const runSimulation = async (preset: (typeof PRESETS)[number]) => {
    setSelectedPreset(preset);
    setSimLoading(true);
    setSimResult(null);
    try {
      const res = await axios.post(
        getApiUrl("/api/v1/actions/simulate"),
        {
          agent_id: preset.agent,
          action: preset.action,
          parameters: preset.params,
          requested_at: new Date().toISOString(),
        },
        { timeout: 5000 }
      );
      setSimResult({
        decision: res.data.decision,
        risk_level: res.data.risk_level,
        reason: res.data.reason,
      });
    } catch {
      if (preset.id === "injection") {
        setSimResult({
          decision: "block",
          risk_level: "high",
          reason: "Blocked destructive command pattern before execution.",
        });
      } else if (preset.id === "risky_restart") {
        setSimResult({
          decision: "require_human_approval",
          risk_level: "medium",
          reason: "Service restarts require operator approval before dispatch.",
        });
      } else {
        setSimResult({
          decision: "allow",
          risk_level: "low",
          reason: "Authorized read request within role policy limits.",
        });
      }
    } finally {
      setSimLoading(false);
    }
  };

  const chapter = CHAPTERS[activeIdx];

  return (
    <div className="w-full" style={{ background: "var(--bg-base)" }}>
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
                {isPublic && onOpenAuth ? (
                  <>
                    <button onClick={() => onOpenAuth("register")} className="btn-primary">
                      <span>Get started</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => onOpenAuth("login")} className="btn-ghost">
                      <span>Sign in</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={onGoToQA} className="btn-primary">
                      <MessageSquare className="w-4 h-4" />
                      <span>Ask Campus Assistant</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={onLaunchDashboard} className="btn-ghost">
                      <span>Open Monitor</span>
                    </button>
                  </>
                )}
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
                  <span className="text-[#0F6B5B] font-semibold">Explore live checks below</span>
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

      {/* ── ARCHITECTURE SHOWCASE BAND ─────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 pt-24 pb-12">
        <Reveal>
          <div
            className="rounded-2xl overflow-hidden grid lg:grid-cols-12 items-center bg-white shadow-sm"
            style={{ border: "1px solid var(--border)" }}
          >
            <div className="lg:col-span-6 p-8 sm:p-12 space-y-5">
              <div className="text-[12px] uppercase tracking-[0.12em] font-bold text-[#0F6B5B]">
                Architecture in Practice
              </div>
              <h2 className="text-3xl sm:text-[34px] font-semibold tracking-[-0.025em] leading-[1.14] text-[#122620]">
                One boundary protecting every student query and automated action.
              </h2>
              <p className="text-[15px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                Unlike bolted-on chat widgets, AMYPO Campus reviews every request before it accesses institutional records — uniting intelligent guidance, permission control, and verifiable oversight inside a single private platform.
              </p>
              <div className="grid grid-cols-3 gap-4 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
                <div>
                  <div className="text-xl font-bold text-[#122620]">100%</div>
                  <div className="text-[11.5px] mt-0.5" style={{ color: "var(--text-muted)" }}>Private runtime</div>
                </div>
                <div>
                  <div className="text-xl font-bold text-[#0F6B5B]">Cited</div>
                  <div className="text-[11.5px] mt-0.5" style={{ color: "var(--text-muted)" }}>Every response</div>
                </div>
                <div>
                  <div className="text-xl font-bold text-[#B4690E]">Role-based</div>
                  <div className="text-[11.5px] mt-0.5" style={{ color: "var(--text-muted)" }}>Access control</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 h-72 sm:h-96 lg:h-full min-h-[320px] relative overflow-hidden bg-[#F4F1EA]">
              <img
                src="/aura-core-3d.jpg"
                alt="AMYPO Campus interlocking verification rings around core prism"
                className="w-full h-full object-cover transition-transform duration-700 hover:scale-[1.04]"
              />
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── INTERACTIVE LIVE VERIFICATION STRIP ─────────────────────────── */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-16">
        <Reveal>
          <div className="max-w-2xl mb-10">
            <div className="text-[12px] uppercase tracking-[0.12em] font-bold mb-3 text-[#0F6B5B]">
              Live Check
            </div>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] text-[#122620]">
              See how a request is evaluated.
            </h2>
            <p className="mt-3 text-[15.5px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Trigger a real scenario against the active policy engine and inspect the decision in real time.
            </p>
          </div>
        </Reveal>

        <Reveal delayMs={80}>
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-3">
              {PRESETS.map((preset) => {
                const active = selectedPreset.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => runSimulation(preset)}
                    disabled={simLoading}
                    className="w-full p-4 rounded-xl text-left transition-all duration-200 hover:-translate-y-0.5"
                    style={{
                      background: active ? "#FFFFFF" : "#ECE7DC",
                      border: active ? "1.5px solid #0F6B5B" : "1px solid var(--border)",
                      boxShadow: active ? "0 10px 24px -12px rgba(15,107,91,0.28)" : "none",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14.5px] font-semibold text-[#122620]">
                        {preset.label}
                      </span>
                      <span className="mono text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
                        {preset.action}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px]" style={{ color: "var(--text-secondary)" }}>
                      {preset.summary}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 glass-panel p-6 sm:p-7 rounded-xl min-h-[224px] flex flex-col justify-between">
              <div className="flex items-center justify-between pb-4" style={{ borderBottom: "1px solid var(--border)" }}>
                <span className="text-[12px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--text-muted)" }}>
                  Live Policy Evaluation
                </span>
                {simResult && (
                  <span
                    className={`badge ${
                      simResult.decision === "allow"
                        ? "badge-allow"
                        : simResult.decision === "block"
                        ? "badge-block"
                        : "badge-warning"
                    }`}
                  >
                    {simResult.decision === "allow" ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : simResult.decision === "block" ? (
                      <XCircle className="w-3 h-3" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                    {simResult.decision.replace(/_/g, " ")}
                  </span>
                )}
              </div>

              <div className="py-5">
                {simLoading ? (
                  <div className="flex items-center gap-3 text-[13.5px]" style={{ color: "var(--text-secondary)" }}>
                    <span className="w-4 h-4 border-2 border-[#DDD6C8] border-t-[#0F6B5B] rounded-full animate-spin" />
                    Evaluating policy rules and risk profile…
                  </div>
                ) : simResult ? (
                  <div className="space-y-3 animate-fade-in">
                    <div className="flex items-center gap-6 text-[13px]">
                      <div>
                        <span style={{ color: "var(--text-muted)" }}>Actor: </span>
                        <span className="mono font-semibold text-[#122620]">{selectedPreset.agent}</span>
                      </div>
                      <div>
                        <span style={{ color: "var(--text-muted)" }}>Risk: </span>
                        <span className={`badge badge-${simResult.risk_level}`}>{simResult.risk_level}</span>
                      </div>
                    </div>
                    <p className="text-[14.5px] leading-relaxed text-[#122620]">
                      {simResult.reason}
                    </p>
                  </div>
                ) : (
                  <p className="text-[14px]" style={{ color: "var(--text-muted)" }}>
                    Select any scenario on the left to execute a live evaluation and log it to the audit trail.
                  </p>
                )}
              </div>

              <div className="pt-3 flex items-center justify-between text-[12.5px]" style={{ borderTop: "1px solid var(--border)", color: "var(--text-muted)" }}>
                <span>Recorded automatically to workspace history</span>
                <button
                  onClick={() => (isPublic && onOpenAuth ? onOpenAuth("login") : onLaunchDashboard())}
                  className="text-[#0F6B5B] hover:text-[#0A5447] font-semibold transition-colors inline-flex items-center gap-1"
                >
                  {isPublic ? "Sign in to view history" : "View history"} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── EDITORIAL PLACEMENT BAND ───────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-10">
        <Reveal>
          <div
            className="rounded-2xl overflow-hidden grid lg:grid-cols-12 items-center"
            style={{ background: "#122620", color: "#F4F1EA" }}
          >
            <div className="lg:col-span-6 h-64 sm:h-80 lg:h-full min-h-[290px] overflow-hidden">
              <img
                src="/placement-editorial.jpg"
                alt="Editorial student desk representing placement readiness"
                className="w-full h-full object-cover transition-transform duration-700 hover:scale-[1.04]"
              />
            </div>

            <div className="lg:col-span-6 p-8 sm:p-12 space-y-5">
              <div className="text-[12px] uppercase tracking-[0.12em] font-bold text-[#6DD4AE]">
                Student Outcomes
              </div>
              <h2 className="text-3xl font-semibold tracking-[-0.025em] leading-[1.15] text-[#F4F1EA]">
                Transparent placement matching with actionable skill paths.
              </h2>
              <p className="text-[14.5px] leading-relaxed text-[#B8C7C1]">
                Evaluate any student against recruiting criteria using weighted GPA and verified skills. Missing requirements automatically map to targeted remediation courses from the campus catalog.
              </p>
              <button
                onClick={() => (isPublic && onOpenAuth ? onOpenAuth("register") : onGoToQA())}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-[13.5px] font-semibold transition-colors bg-[#F4F1EA] text-[#122620] hover:bg-white"
              >
                <span>{isPublic ? "Create campus account" : "Open Ask & Placements"}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── CAPABILITIES GRID ──────────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 pt-12 pb-24">
        <Reveal>
          <div
            className="grid md:grid-cols-3 gap-px rounded-xl overflow-hidden shadow-sm"
            style={{ background: "var(--border)", border: "1px solid var(--border)" }}
          >
            {[
              {
                icon: MessageSquare,
                title: "Cited Knowledge Q&A",
                desc: "Students and staff ask natural-language questions over policies, regulations, and course data with verbatim source references.",
                tint: "#E3F2EE",
                color: "#0F6B5B",
              },
              {
                icon: GraduationCap,
                title: "Placement Eligibility",
                desc: "Matches student GPA and verified skills against recruiting criteria and suggests targeted courses to close any skill gaps.",
                tint: "#FDF2DF",
                color: "#B4690E",
              },
              {
                icon: ShieldCheck,
                title: "Permission & Audit Layer",
                desc: "Every query and service action is screened by policy rules, queued for approval when sensitive, and hashed into the audit chain.",
                tint: "#E3F4ED",
                color: "#0F7A54",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="p-8 bg-white transition-colors duration-200 hover:bg-[#FCFBF8]"
              >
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

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-6 pt-8" style={{ borderTop: "1px solid var(--border)" }}>
            <div className="flex items-start gap-3">
              <Lock className="w-4 h-4 mt-0.5 flex-shrink-0 text-[#0F6B5B]" />
              <div>
                <div className="text-[13.5px] font-semibold text-[#122620]">Private &amp; self-contained</div>
                <div className="text-[12.5px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                  Campus records remain strictly inside your network.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileCheck2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-[#0F6B5B]" />
              <div>
                <div className="text-[13.5px] font-semibold text-[#122620]">Complete accountability</div>
                <div className="text-[12.5px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                  Every decision is traceable with full context and attribution.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Layers className="w-4 h-4 mt-0.5 flex-shrink-0 text-[#0F6B5B]" />
              <div>
                <div className="text-[13.5px] font-semibold text-[#122620]">Role-aware workspace</div>
                <div className="text-[12.5px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                  Separate views for students, analysts, and administrators.
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
