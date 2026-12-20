import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Code2,
  ListChecks,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import {
  studentApi,
  type CodingChallenge,
  type CodingSubmitResponse,
  type FinalEvaluationReport,
  type McqGenerateResponse,
  type McqSubmitResponse,
  type VoiceAgentQuestion,
  type VoiceTurnResponse,
} from "../services/studentApi";

type Phase = "setup" | "voice" | "mcq" | "coding" | "report";

export function VoiceInterviewAgent({ onCompleted }: { onCompleted?: () => void }) {
  const [phase, setPhase] = useState<Phase>("setup");
  const [voiceCount, setVoiceCount] = useState(3);
  const [mcqCount, setMcqCount] = useState(5);
  const [category, setCategory] = useState("all");
  const [voiceRate, setVoiceRate] = useState(1.0);
  const [muted, setMuted] = useState(false);

  // Real browser SpeechSynthesis voice model selector
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState("");

  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  // Phase 1: Audio-first Voice Interview state (question text hidden by default)
  const [questions, setQuestions] = useState<VoiceAgentQuestion[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [evaluatingTurn, setEvaluatingTurn] = useState(false);
  const [lastTurn, setLastTurn] = useState<VoiceTurnResponse | null>(null);
  const [voiceAttemptIds, setVoiceAttemptIds] = useState<string[]>([]);
  const [showTranscriptFallback, setShowTranscriptFallback] = useState(false);

  // Phase 2: Unique Skill MCQ state
  const [mcqSet, setMcqSet] = useState<McqGenerateResponse | null>(null);
  const [mcqChoices, setMcqChoices] = useState<Record<string, number>>({});
  const [mcqLoading, setMcqLoading] = useState(false);
  const [mcqSubmitting, setMcqSubmitting] = useState(false);
  const [mcqResult, setMcqResult] = useState<McqSubmitResponse | null>(null);
  const [mcqAttemptIds, setMcqAttemptIds] = useState<string[]>([]);

  // Phase 3: Unique Coding Challenge state
  const [codingChallenge, setCodingChallenge] = useState<CodingChallenge | null>(null);
  const [codingLang, setCodingLang] = useState<"python" | "javascript">("python");
  const [code, setCode] = useState("");
  const [codingLoading, setCodingLoading] = useState(false);
  const [codingSubmitting, setCodingSubmitting] = useState(false);
  const [codingResult, setCodingResult] = useState<CodingSubmitResponse | null>(null);

  // Phase 4: Final report state
  const [report, setReport] = useState<FinalEvaluationReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  const recRef = useRef<any>(null);
  const timerRef = useRef<number | null>(null);

  // Discover natural SpeechSynthesis voices for the Voice Model selector
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis
        .getVoices()
        .filter((v) => v.lang.toLowerCase().startsWith("en"))
        .sort((a, b) => {
          const score = (v: SpeechSynthesisVoice) =>
            /natural|neural|google|aria|jenny|ravi|samantha/i.test(v.name) ? 0 : 1;
          return score(a) - score(b);
        });
      setAvailableVoices(list);
      if (list.length > 0 && !selectedVoiceUri) {
        setSelectedVoiceUri(list[0].voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
    };
  }, [selectedVoiceUri]);

  const stopSpeaking = useCallback(() => {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    setIsSpeaking(false);
  }, []);

  const stopListening = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    setIsListening(false);
  }, []);

  const speak = useCallback(
    (text: string, onDone?: () => void) => {
      if (muted || typeof window === "undefined" || !("speechSynthesis" in window)) {
        onDone?.();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = voiceRate;
        utter.pitch = 1.0;
        const voices = availableVoices.length ? availableVoices : window.speechSynthesis.getVoices();
        const picked =
          voices.find((v) => v.voiceURI === selectedVoiceUri) ||
          voices.find((v) => /natural|neural|google|aria|samantha|microsoft/i.test(v.name)) ||
          voices.find((v) => v.lang.startsWith("en"));
        if (picked) utter.voice = picked;
        utter.onstart = () => setIsSpeaking(true);
        utter.onend = () => {
          setIsSpeaking(false);
          onDone?.();
        };
        utter.onerror = () => {
          setIsSpeaking(false);
          onDone?.();
        };
        window.speechSynthesis.speak(utter);
      } catch {
        setIsSpeaking(false);
        onDone?.();
      }
    },
    [muted, voiceRate, availableVoices, selectedVoiceUri]
  );

  const startMic = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setError("Live voice input requires Chrome or Edge. You can type your response below.");
      return;
    }
    stopSpeaking();
    setError("");
    try {
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      let committed = transcript.trim();
      rec.onresult = (ev: any) => {
        let finals = "";
        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const piece = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) finals += piece + " ";
          else interim += piece;
        }
        if (finals) committed = `${committed} ${finals}`.trim();
        setTranscript(`${committed}${interim ? " " + interim : ""}`.trim());
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      recRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setError("Microphone access denied. Check browser permissions or type your answer.");
    }
  }, [stopSpeaking, transcript]);

  useEffect(() => {
    if (phase !== "voice" || !isListening) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }
    timerRef.current = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [phase, isListening]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      stopListening();
    };
  }, [stopSpeaking, stopListening]);

  const handleStartSession = async () => {
    setStarting(true);
    setError("");
    setVoiceAttemptIds([]);
    setLastTurn(null);
    setTranscript("");
    setMcqSet(null);
    setMcqChoices({});
    setMcqResult(null);
    setMcqAttemptIds([]);
    setCodingChallenge(null);
    setCodingResult(null);
    setReport(null);
    setElapsed(0);
    try {
      const res = await studentApi.startVoiceAgent(voiceCount, category);
      setQuestions(res.questions);
      setQIndex(0);
      setPhase("voice");
      const firstQ = res.questions[0];
      speak(`${res.welcome_speech} ${firstQ.spoken_prompt}`);
    } catch {
      setError("Could not start the Voice Interview Agent. Please try again.");
    } finally {
      setStarting(false);
    }
  };

  const launchMcqPhase = useCallback(async () => {
    stopListening();
    setPhase("mcq");
    setMcqLoading(true);
    setMcqChoices({});
    setMcqResult(null);
    setError("");
    try {
      const gen = await studentApi.generateMcqs(mcqCount, "auto");
      setMcqSet(gen);
      speak(
        `Now starting your personalized Skill MCQ round with ${gen.count} unique questions.`
      );
    } catch {
      setError("Could not generate unique MCQs. Please retry.");
    } finally {
      setMcqLoading(false);
    }
  }, [mcqCount, speak, stopListening]);

  const launchCodingPhase = useCallback(async () => {
    stopSpeaking();
    setPhase("coding");
    setCodingLoading(true);
    setCodingResult(null);
    setError("");
    try {
      const { challenge } = await studentApi.startCodingChallenge();
      setCodingChallenge(challenge);
      setCodingLang("python");
      setCode(challenge.starter_code_python);
      speak(
        `Now moving to your coding challenge: ${challenge.title}. Write and test your solution in the code editor.`
      );
    } catch {
      setError("Could not load your unique coding challenge. Please retry.");
    } finally {
      setCodingLoading(false);
    }
  }, [speak, stopSpeaking]);

  const handleSubmitVoiceAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentQ = questions[qIndex];
    if (!currentQ || transcript.trim().length < 3) return;
    stopListening();
    stopSpeaking();
    setEvaluatingTurn(true);
    setError("");
    const isLast = qIndex >= questions.length - 1;
    try {
      const turn = await studentApi.submitVoiceTurn(currentQ.id, transcript.trim(), isLast);
      setLastTurn(turn);
      setVoiceAttemptIds((prev) => [...prev, turn.attempt_id]);
      setTranscript("");
      setElapsed(0);
      onCompleted?.();
      speak(turn.spoken_feedback);
    } catch {
      setError("Could not evaluate your spoken answer. Please try again.");
    } finally {
      setEvaluatingTurn(false);
    }
  };

  const handleAdvanceAfterTurn = () => {
    stopSpeaking();
    setLastTurn(null);
    setTranscript("");
    setElapsed(0);
    if (qIndex + 1 < questions.length) {
      const nextIdx = qIndex + 1;
      setQIndex(nextIdx);
      speak(questions[nextIdx].spoken_prompt);
    } else {
      launchMcqPhase();
    }
  };

  const handleSubmitMcqs = async () => {
    if (!mcqSet) return;
    const answers = mcqSet.questions
      .filter((q) => mcqChoices[q.attempt_id] !== undefined)
      .map((q) => ({ attempt_id: q.attempt_id, selected_index: mcqChoices[q.attempt_id] }));
    if (answers.length === 0) {
      setError("Please select an answer for at least one MCQ before continuing.");
      return;
    }
    stopSpeaking();
    setMcqSubmitting(true);
    setError("");
    try {
      const graded = await studentApi.submitMcqs(answers);
      setMcqResult(graded);
      setMcqAttemptIds(graded.results.map((r) => r.attempt_id));
      await launchCodingPhase();
    } catch {
      setError("Failed to grade MCQs. Please retry.");
    } finally {
      setMcqSubmitting(false);
    }
  };

  const handleSubmitCoding = async () => {
    if (!codingChallenge || code.trim().length < 5) return;
    setCodingSubmitting(true);
    setError("");
    try {
      const res = await studentApi.submitCodingChallenge(codingChallenge.id, code, codingLang);
      setCodingResult(res);
      onCompleted?.();
    } catch {
      setError("Could not evaluate your code submission. Please try again.");
    } finally {
      setCodingSubmitting(false);
    }
  };

  const handleFinalizeReport = async () => {
    setReportLoading(true);
    setError("");
    try {
      const finalEval = await studentApi.getFinalEvaluation(
        voiceAttemptIds,
        mcqAttemptIds,
        codingResult?.attempt_id
      );
      setReport(finalEval);
      setPhase("report");
      onCompleted?.();
      speak(finalEval.spoken_summary);
    } catch {
      setError("Failed to compute final placement evaluation.");
    } finally {
      setReportLoading(false);
    }
  };

  const currentQ = questions[qIndex];
  const timerStr = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  return (
    <div className="space-y-5">
      {/* 4-Stage HackerRank Pipeline Stepper */}
      <div className="rounded-xl border border-[#DDD6C8] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold">
          {(
            [
              { id: "voice", label: "1. Voice Interview", icon: Mic },
              { id: "mcq", label: "2. Skill MCQs", icon: ListChecks },
              { id: "coding", label: "3. Coding Challenge", icon: Code2 },
              { id: "report", label: "4. Final Verdict", icon: Award },
            ] as const
          ).map((step, idx) => {
            const order = ["setup", "voice", "mcq", "coding", "report"];
            const active = phase === step.id;
            const done = order.indexOf(phase) > order.indexOf(step.id);
            return (
              <React.Fragment key={step.id}>
                <span
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border"
                  style={{
                    background: active ? "#122620" : done ? "#E3F4ED" : "#FAF8F4",
                    color: active ? "#F4F1EA" : done ? "#0B5D40" : "#5C6E68",
                    borderColor: active ? "#122620" : done ? "#B7DEC9" : "#DDD6C8",
                  }}
                >
                  <step.icon className="w-3.5 h-3.5" />
                  {step.label}
                </span>
                {idx < 3 && <ArrowRight className="w-3.5 h-3.5 text-[#A5A095] hidden sm:inline" />}
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[12px]">
          <button
            type="button"
            onClick={() => {
              if (!muted) stopSpeaking();
              setMuted((m) => !m);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] bg-[#FAF8F4] font-medium text-[#122620]"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-[#5C6E68]" /> : <Volume2 className="w-3.5 h-3.5 text-[#0F6B5B]" />}
            {muted ? "Muted" : "Voice On"}
          </button>
          <select
            value={voiceRate}
            onChange={(e) => setVoiceRate(Number(e.target.value))}
            className="px-2 py-1.5 rounded-lg border border-[#DDD6C8] bg-[#FAF8F4] text-[#122620] font-medium"
            aria-label="Voice speed"
          >
            <option value={0.9}>0.9x</option>
            <option value={1.0}>1.0x</option>
            <option value={1.15}>1.15x</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="px-4 py-2.5 rounded-xl bg-[#FBEAEA] border border-[#EBC2C2] text-[12.5px] text-[#962626]">
          {error}
        </div>
      )}

      {/* ── SETUP ── */}
      {phase === "setup" && (
        <div className="rounded-2xl border border-[#DDD6C8] bg-white p-6 sm:p-8 space-y-6">
          <div className="grid lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E3F2EE] text-[#0F6B5B] text-[11px] font-semibold uppercase tracking-wider">
                <Volume2 className="w-3 h-3" />
                AI Placement Screener
              </div>
              <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[#122620]">
                Audio-First Voice Interview → Unique MCQs → Coding Challenge
              </h2>
              <p className="text-[13.5px] text-[#5C6E68] leading-relaxed">
                Every candidate receives a <strong>personalized, non-repeating</strong> assessment:
                Phase 1 conducts an audio-only spoken interview (starting with your introduction, no
                question text shown on screen), Phase 2 tests unique skill MCQs, and Phase 3 assigns
                a unique coding problem with live test-case evaluation.
              </p>
            </div>
            <div className="lg:col-span-4">
              <div className="rounded-xl overflow-hidden border border-[#E3DDD1] bg-[#F7F5F0]">
                <img
                  src="/images/career-studio.jpg"
                  alt="AI interview studio and coding assessment illustration"
                  className="w-full aspect-[16/10] object-cover object-center transition-transform duration-500 hover:scale-[1.03]"
                />
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block">
              <span className="text-[12px] font-medium text-[#3E524C]">AI Voice Model</span>
              <div className="mt-1 flex gap-1.5">
                <select
                  value={selectedVoiceUri}
                  onChange={(e) => setSelectedVoiceUri(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[12.5px] bg-white truncate"
                >
                  {availableVoices.length === 0 ? (
                    <option value="">Default System Voice</option>
                  ) : (
                    availableVoices.slice(0, 12).map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => speak("Hello! I am your AMYPO AI Placement Interviewer.")}
                  className="px-2.5 py-2 rounded-lg border border-[#DDD6C8] bg-[#FAF8F4] hover:bg-[#ECE7DC] text-[12px] font-medium text-[#122620] flex-shrink-0"
                  title="Preview selected voice"
                >
                  <Volume2 className="w-4 h-4 text-[#0F6B5B]" />
                </button>
              </div>
            </label>

            <label className="block">
              <span className="text-[12px] font-medium text-[#3E524C]">Topic Track</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
              >
                <option value="all">Intro + Balanced Mix</option>
                <option value="dsa">DSA</option>
                <option value="dbms">DBMS</option>
                <option value="os">Operating Systems</option>
                <option value="cn">Computer Networks</option>
                <option value="oops">OOP</option>
                <option value="technical">Technical</option>
                <option value="hr">HR &amp; Intro</option>
              </select>
            </label>

            <label className="block">
              <span className="text-[12px] font-medium text-[#3E524C]">Voice Questions</span>
              <select
                value={voiceCount}
                onChange={(e) => setVoiceCount(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
              >
                <option value={2}>2 Questions (Quick)</option>
                <option value={3}>3 Questions (Standard)</option>
                <option value={5}>5 Questions (Full)</option>
              </select>
            </label>

            <label className="block">
              <span className="text-[12px] font-medium text-[#3E524C]">Unique MCQs</span>
              <select
                value={mcqCount}
                onChange={(e) => setMcqCount(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-[#DDD6C8] text-[13px] bg-white"
              >
                <option value={5}>5 Unique MCQs</option>
                <option value={8}>8 Unique MCQs</option>
                <option value={10}>10 Unique MCQs</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            onClick={handleStartSession}
            disabled={starting}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#122620] text-[#F4F1EA] text-[14px] font-semibold hover:bg-[#0F6B5B] transition-colors disabled:opacity-60"
          >
            <Play className="w-4 h-4" />
            {starting ? "Launching Voice Interviewer…" : "Start Live Placement Screening"}
          </button>
        </div>
      )}

      {/* ── PHASE 1: AUDIO-FIRST VOICE INTERVIEW (NO QUESTION TEXT SHOWN) ── */}
      {phase === "voice" && currentQ && (
        <div className="rounded-2xl border border-[#DDD6C8] bg-white overflow-hidden">
          <div className="bg-[#122620] text-[#F4F1EA] p-6 sm:p-8 flex flex-col items-center text-center space-y-5">
            <div className="w-full flex items-center justify-between text-[12px]">
              <span className="px-3 py-1 rounded-full bg-white/10 font-semibold uppercase tracking-wider text-[#A7E3CE]">
                Question {qIndex + 1} of {questions.length} · {qIndex === 0 ? "Introduction" : currentQ.category.toUpperCase()}
              </span>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-md mono bg-white/10 font-semibold">{timerStr}</span>
                <button
                  type="button"
                  onClick={() => (isSpeaking ? stopSpeaking() : speak(currentQ.spoken_prompt))}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[12px] font-medium"
                >
                  {isSpeaking ? <Square className="w-3 h-3" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {isSpeaking ? "Stop Audio" : "Replay Question"}
                </button>
              </div>
            </div>

            {/* Animated AI Interviewer Voice Orb */}
            <div className="relative py-4 flex flex-col items-center gap-4">
              <div
                className="w-24 h-24 rounded-full flex items-center justify-center transition-all duration-300"
                style={{
                  background: isSpeaking ? "#0F6B5B" : isListening ? "#B4690E" : "#1D3B32",
                  boxShadow: isSpeaking
                    ? "0 0 0 14px rgba(15, 107, 91, 0.25), 0 0 0 28px rgba(15, 107, 91, 0.1)"
                    : isListening
                    ? "0 0 0 14px rgba(180, 105, 14, 0.25)"
                    : "0 0 0 6px rgba(255, 255, 255, 0.08)",
                }}
              >
                {isListening ? (
                  <Mic className="w-9 h-9 text-white animate-pulse" />
                ) : (
                  <Volume2 className={`w-9 h-9 text-white ${isSpeaking ? "animate-pulse" : ""}`} />
                )}
              </div>

              {/* Equalizer Bars */}
              <div className="flex items-end justify-center gap-1.5 h-6" aria-hidden="true">
                {[12, 20, 16, 24, 14, 22, 12].map((h, i) => (
                  <span
                    key={i}
                    className="w-1.5 rounded-full transition-all duration-200"
                    style={{
                      height: isSpeaking || isListening ? `${h}px` : "5px",
                      background: isListening ? "#F1B963" : "#6EE7B7",
                      opacity: isSpeaking || isListening ? 1 : 0.35,
                    }}
                  />
                ))}
              </div>

              <div className="space-y-1">
                <p className="text-[15px] font-semibold">
                  {isSpeaking
                    ? "AI Interviewer is speaking… listen carefully"
                    : isListening
                    ? "Listening to your answer… speak clearly"
                    : "Listen to the spoken prompt, then record your answer"}
                </p>
                <p className="text-[12px] text-[#B7C7C1]">
                  Listen carefully to the spoken question and respond in your own words.
                </p>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-4">
            {!lastTurn ? (
              <form onSubmit={handleSubmitVoiceAnswer} className="space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={isListening ? stopListening : startMic}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-[13.5px] font-semibold transition-colors"
                    style={{
                      background: isListening ? "#962626" : "#0F6B5B",
                      color: "#FFFFFF",
                    }}
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    {isListening ? "Stop Recording" : "Start Speaking"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowTranscriptFallback((v) => !v)}
                    className="text-[12px] font-medium text-[#5C6E68] hover:text-[#122620]"
                  >
                    {showTranscriptFallback ? "Hide text input" : "Mic unavailable? Type response"}
                  </button>

                  <button
                    type="button"
                    onClick={launchMcqPhase}
                    className="ml-auto text-[12px] font-medium text-[#5C6E68] hover:text-[#122620] underline"
                  >
                    Skip to MCQ round
                  </button>
                </div>

                {(showTranscriptFallback || transcript.length > 0 || isListening) && (
                  <textarea
                    required
                    rows={3}
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    placeholder="Your spoken answer transcript will appear here…"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDD6C8] text-[13px] focus:outline-none focus:border-[#0F6B5B]"
                  />
                )}

                <button
                  type="submit"
                  disabled={evaluatingTurn || transcript.trim().length < 3}
                  className="px-5 py-2.5 rounded-xl bg-[#122620] text-[#F4F1EA] text-[13px] font-semibold hover:bg-[#0F6B5B] disabled:opacity-50"
                >
                  {evaluatingTurn ? "Scoring Spoken Answer…" : "Submit Spoken Answer"}
                </button>
              </form>
            ) : (
              <div className="p-4 rounded-xl border border-[#B7DEC9] bg-[#F3FAF8] space-y-3 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#0B5D40] inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Response Recorded &amp; Scored
                  </span>
                  <span className="text-[20px] font-bold text-[#0F6B5B]">
                    {lastTurn.rubric_score}/100
                  </span>
                </div>
                <p className="text-[#3E524C]">{lastTurn.spoken_feedback}</p>
                <button
                  type="button"
                  onClick={handleAdvanceAfterTurn}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#122620] text-[#F4F1EA] text-[13px] font-semibold hover:bg-[#0F6B5B]"
                >
                  {qIndex + 1 < questions.length ? "Next Spoken Question" : "Proceed to Unique Skill MCQs"}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── PHASE 2: ADAPTIVE NON-REPEATING SKILL MCQS ── */}
      {phase === "mcq" && (
        <div className="rounded-2xl border border-[#DDD6C8] bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#0F6B5B]">
                Phase 2 · Non-Repeating Skill Assessment
              </div>
              <h3 className="text-[18px] font-semibold text-[#122620] mt-0.5">
                Complete Your Personalized MCQ Round
              </h3>
              {mcqSet && (
                <p className="text-[12.5px] text-[#5C6E68] mt-0.5">
                  Generated <strong>{mcqSet.count}</strong> unique questions · Excluded{" "}
                  <strong>{mcqSet.previously_seen_excluded}</strong> previously attended question(s)
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={launchCodingPhase}
              className="text-[12px] font-medium text-[#5C6E68] hover:text-[#122620] underline"
            >
              Skip to Coding Challenge
            </button>
          </div>

          {mcqLoading || !mcqSet ? (
            <div className="py-10 text-center text-[13px] text-[#5C6E68] inline-flex items-center justify-center gap-2 w-full">
              <RefreshCw className="w-4 h-4 animate-spin text-[#0F6B5B]" />
              Generating fresh non-repeating MCQs for your skills…
            </div>
          ) : (
            <div className="space-y-4">
              {mcqSet.questions.map((q, qi) => (
                <div key={q.attempt_id} className="p-4 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase">
                    <span className="text-[#0F6B5B]">Q{qi + 1} · {q.skill}</span>
                    <span className="text-[#6B7B75]">{q.difficulty}</span>
                  </div>
                  <p className="text-[13.5px] font-semibold text-[#122620]">{q.question}</p>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {q.options.map((opt, oi) => {
                      const picked = mcqChoices[q.attempt_id] === oi;
                      return (
                        <button
                          key={oi}
                          type="button"
                          onClick={() => setMcqChoices((prev) => ({ ...prev, [q.attempt_id]: oi }))}
                          className="text-left px-3 py-2.5 rounded-lg border text-[12.5px] transition-colors"
                          style={{
                            borderColor: picked ? "#0F6B5B" : "#DDD6C8",
                            background: picked ? "#E3F2EE" : "#FFFFFF",
                            fontWeight: picked ? 600 : 400,
                            color: "#122620",
                          }}
                        >
                          <span className="mr-2 font-semibold text-[#5C6E68]">
                            {String.fromCharCode(65 + oi)}.
                          </span>
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={handleSubmitMcqs}
                disabled={mcqSubmitting}
                className="w-full py-3 rounded-xl bg-[#122620] text-[#F4F1EA] text-[14px] font-semibold hover:bg-[#0F6B5B] disabled:opacity-60"
              >
                {mcqSubmitting ? "Grading MCQs…" : "Submit MCQs & Start Unique Coding Challenge"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── PHASE 3: PERSONALIZED UNIQUE CODING CHALLENGE ── */}
      {phase === "coding" && (
        <div className="rounded-2xl border border-[#DDD6C8] bg-white p-6 space-y-5">
          {codingLoading || !codingChallenge ? (
            <div className="py-12 text-center text-[13px] text-[#5C6E68] inline-flex items-center justify-center gap-2 w-full">
              <RefreshCw className="w-4 h-4 animate-spin text-[#0F6B5B]" />
              Assigning your unique coding challenge…
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DDD6C8]">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#0F6B5B]">
                    Phase 3 · Personalized Coding Assessment ({codingChallenge.id})
                  </div>
                  <h3 className="text-[19px] font-semibold text-[#122620] mt-0.5">
                    {codingChallenge.title}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FDF2DF] text-[#8A4F07] border border-[#EBD0A2]">
                    {codingChallenge.difficulty}
                  </span>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#E3F2EE] text-[#0F6B5B]">
                    {codingChallenge.total_tests} Test Cases
                  </span>
                </div>
              </div>

              <div className="grid lg:grid-cols-12 gap-5">
                {/* Problem Statement */}
                <div className="lg:col-span-5 space-y-4 text-[13px]">
                  <p className="text-[#122620] leading-relaxed">{codingChallenge.prompt}</p>
                  <div className="space-y-2">
                    <div className="text-[12px] font-semibold text-[#5C6E68] uppercase tracking-wider">Examples</div>
                    {codingChallenge.examples.map((ex, i) => (
                      <div key={i} className="p-3 rounded-lg bg-[#FAF8F4] border border-[#DDD6C8] mono text-[11.5px] space-y-1">
                        <div><strong>Input:</strong> {ex.input}</div>
                        <div><strong>Output:</strong> {ex.output}</div>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <div className="text-[12px] font-semibold text-[#5C6E68] uppercase tracking-wider">Constraints</div>
                    <ul className="list-disc pl-4 text-[12px] text-[#3E524C] space-y-0.5">
                      {codingChallenge.constraints.map((c, i) => <li key={i}>{c}</li>)}
                    </ul>
                  </div>
                </div>

                {/* Code Editor & Test Runner */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <select
                        value={codingLang}
                        onChange={(e) => {
                          const lang = e.target.value as "python" | "javascript";
                          setCodingLang(lang);
                          setCode(lang === "python" ? codingChallenge.starter_code_python : codingChallenge.starter_code_js);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[#DDD6C8] text-[12.5px] font-semibold bg-[#FAF8F4]"
                      >
                        <option value="python">Python 3</option>
                        <option value="javascript">JavaScript</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setCode(codingLang === "python" ? codingChallenge.starter_code_python : codingChallenge.starter_code_js)
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-[#DDD6C8] text-[12px] text-[#5C6E68] hover:text-[#122620]"
                      >
                        Reset Starter
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleSubmitCoding}
                      disabled={codingSubmitting}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0F6B5B] text-white text-[12.5px] font-semibold hover:bg-[#0A5447] disabled:opacity-60"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {codingSubmitting ? "Running Tests…" : "Run & Submit Code"}
                    </button>
                  </div>

                  <textarea
                    rows={12}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Tab") {
                        e.preventDefault();
                        const target = e.currentTarget;
                        const start = target.selectionStart;
                        const end = target.selectionEnd;
                        const next = code.substring(0, start) + "    " + code.substring(end);
                        setCode(next);
                        requestAnimationFrame(() => {
                          target.selectionStart = target.selectionEnd = start + 4;
                        });
                      }
                    }}
                    spellCheck={false}
                    className="w-full p-3.5 rounded-xl bg-[#122620] text-[#F4F1EA] mono text-[12.5px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0F6B5B]"
                  />

                  {codingResult && (
                    <div className="p-4 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] space-y-2.5 text-[12.5px]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#122620]">
                          {codingResult.summary}
                        </span>
                        <span className="text-[18px] font-bold text-[#0F6B5B]">
                          {codingResult.score}/100
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {codingResult.test_results.map((tr, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-semibold border"
                            style={{
                              background: tr.passed ? "#E3F4ED" : "#FBEAEA",
                              borderColor: tr.passed ? "#B7DEC9" : "#EBC2C2",
                              color: tr.passed ? "#0B5D40" : "#962626",
                            }}
                          >
                            {tr.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                            Test {i + 1}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleFinalizeReport}
                    disabled={reportLoading}
                    className="w-full py-3 rounded-xl bg-[#122620] text-[#F4F1EA] text-[14px] font-semibold hover:bg-[#0F6B5B] disabled:opacity-60"
                  >
                    {reportLoading
                      ? "Compiling Final Verdict…"
                      : codingResult
                      ? "View Complete Placement Evaluation"
                      : "Finish & View Placement Evaluation"}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── PHASE 4: COMPLETE UNIFIED EVALUATION REPORT ── */}
      {phase === "report" && report && (
        <div className="rounded-2xl border border-[#DDD6C8] bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#DDD6C8]">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#0F6B5B]">
                Complete Placement Evaluation Report
              </div>
              <h3 className="text-[22px] font-semibold text-[#122620] mt-0.5">{report.verdict}</h3>
              <p className="text-[12.5px] text-[#5C6E68] mt-1">{report.spoken_summary}</p>
            </div>
            <div className="px-5 py-3 rounded-2xl bg-[#E3F4ED] text-[#0B5D40] text-center">
              <div className="text-[28px] font-bold leading-none">{report.overall_score}</div>
              <div className="text-[11px] font-semibold mt-0.5">/100 · Grade {report.grade}</div>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] space-y-2">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#5C6E68]">
                Voice Interview (40%)
              </div>
              <div className="text-[22px] font-bold text-[#122620]">{report.voice.avg_score}/100</div>
              <div className="text-[12px] text-[#3E524C] grid grid-cols-3 gap-2 pt-1">
                <span>Concepts: <strong>{report.voice.concept_avg}/60</strong></span>
                <span>Depth: <strong>{report.voice.depth_avg}/25</strong></span>
                <span>Structure: <strong>{report.voice.structure_avg}/15</strong></span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] space-y-2">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#5C6E68]">
                Unique Skill MCQs (30%)
              </div>
              <div className="text-[22px] font-bold text-[#0F6B5B]">
                {report.mcq.correct}/{report.mcq.total} ({report.mcq.accuracy_pct}%)
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {report.mcq.skill_breakdown.map((s) => (
                  <span
                    key={s.skill}
                    className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white border border-[#DDD6C8] text-[#122620]"
                  >
                    {s.skill}: {s.accuracy_pct}%
                  </span>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] space-y-2">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#5C6E68]">
                Coding Challenge (30%)
              </div>
              <div className="text-[22px] font-bold text-[#122620]">
                {report.coding ? `${report.coding.score}/100` : "Skipped"}
              </div>
              <p className="text-[12px] text-[#3E524C]">
                {report.coding
                  ? `${report.coding.title} (${report.coding.passed}/${report.coding.total} tests)`
                  : "Complete Phase 3 for full coding weight."}
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4 text-[12.5px]">
            <div className="p-4 rounded-xl bg-[#F3FAF8] border border-[#B7DEC9] space-y-1.5">
              <div className="font-semibold text-[#0B5D40]">Strengths</div>
              <ul className="list-disc pl-4 space-y-1 text-[#3E524C]">
                {report.strengths.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
            <div className="p-4 rounded-xl bg-[#FDF2DF] border border-[#EBD0A2] space-y-1.5">
              <div className="font-semibold text-[#8A4F07]">Areas to Improve</div>
              {report.weak_areas.length > 0 ? (
                <ul className="list-disc pl-4 space-y-1 text-[#3E524C]">
                  {report.weak_areas.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              ) : (
                <p className="text-[#3E524C]">No major gaps detected in this session.</p>
              )}
            </div>
            <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#DDD6C8] space-y-1.5">
              <div className="font-semibold text-[#122620]">Next Action Plan</div>
              <ul className="list-disc pl-4 space-y-1 text-[#3E524C]">
                {report.action_plan.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          </div>

          {mcqResult && (
            <div className="space-y-2 pt-2 border-t border-[#DDD6C8]">
              <div className="text-[13px] font-semibold text-[#122620]">Detailed MCQ Review</div>
              <div className="grid gap-2">
                {mcqResult.results.map((r, i) => (
                  <div
                    key={r.attempt_id}
                    className="p-3 rounded-lg border text-[12px]"
                    style={{
                      borderColor: r.is_correct ? "#B7DEC9" : "#EBC2C2",
                      background: r.is_correct ? "#F3FAF8" : "#FBEAEA",
                    }}
                  >
                    <div className="flex justify-between font-semibold">
                      <span>Q{i + 1} ({r.skill}): {r.question}</span>
                      <span className={r.is_correct ? "text-[#0B5D40]" : "text-[#962626]"}>
                        {r.is_correct ? "✓" : "✗"}
                      </span>
                    </div>
                    <p className="text-[#3E524C] mt-1">
                      Correct: <strong>{r.options[r.correct_index]}</strong> — {r.explanation}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => speak(report.spoken_summary)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DDD6C8] text-[13px] font-medium text-[#122620] hover:bg-[#FAF8F4]"
            >
              <Volume2 className="w-4 h-4 text-[#0F6B5B]" /> Replay Voice Summary
            </button>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setPhase("setup");
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#122620] text-[#F4F1EA] text-[13px] font-semibold hover:bg-[#0F6B5B]"
            >
              <RotateCcw className="w-4 h-4" /> Start New Screening (Fresh Questions)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
