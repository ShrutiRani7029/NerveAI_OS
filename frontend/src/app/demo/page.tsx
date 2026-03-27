"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Activity, AlertTriangle, ArrowRight, Brain, CheckCircle, ChevronRight, GitBranch, Loader2, MessageSquare, Play, RotateCcw, Send, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { useToast } from "@/components/Toast";

const API = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

type Ev = { id: number; agent: string; msg: string; level: string; ts: string };
type Step = { status: string };
type WF = { id: string; title: string; type: string; status: string; steps: Step[] };
type Chat = { role: "user" | "ai"; text: string; loading?: boolean };
type Parsed = { workflows: { type: string; title: string; reason: string }[]; summary: string; urgency: string };

const AC: Record<string, string> = { orchestrator:"text-violet-400", data:"text-cyan-400", decision:"text-blue-400", action:"text-orange-400", verification:"text-green-400", recovery:"text-red-400", debate:"text-pink-400", risk:"text-yellow-400" };
const LB: Record<string, string> = { info:"border-l-blue-500/50", warn:"border-l-yellow-500/50", error:"border-l-red-500/50" };
const STEPS = [{ n:1, t:"Paste meeting notes", d:"AI extracts the work" },{ n:2, t:"AI creates workflows", d:"Pipelines spin up" },{ n:3, t:"Agents execute", d:"8 agents in parallel" },{ n:4, t:"Full audit trail", d:"Every decision logged" }];
const SAMPLES = [
  "We need to onboard Priya Sharma who joins Monday as Senior Engineer. Also procure 5 MacBook Pro M3s for the new team. HR please coordinate.",
  "Legal: draft and review the NDA with TechPartner Inc. urgently. Also onboard Rahul Verma from design team next week.",
  "Procurement: order 10 monitors and 3 standing desks. Sign the vendor contract with CloudBase Ltd by Friday.",
];

export default function DemoPage() {
  const toast = useToast();
  const chatEnd = useRef<HTMLDivElement>(null);
  const evEnd = useRef<HTMLDivElement>(null);
  const ctr = useRef(0);
  const seenRef = useRef(new Set<string>());

  const [txt, setTxt] = useState("");
  const [parsing, setParsing] = useState(false);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [wfs, setWfs] = useState<WF[]>([]);
  const [evs, setEvs] = useState<Ev[]>([]);
  const [msgs, setMsgs] = useState<Chat[]>([{ role:"ai", text:"Hi! I am NerveAI. Paste a meeting transcript and I will auto-create workflows. Or ask me anything." }]);
  const [inp, setInp] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [step, setStep] = useState(0);

  const loadWfs = useCallback(async () => {
    try { const r = await fetch(`${API}/api/workflows`); if (r.ok) setWfs(await r.json()); } catch {}
  }, []);

  const loadLogs = useCallback(async () => {
    try {
      const r = await fetch(`${API}/api/observability/logs?limit=60`);
      if (!r.ok) return;
      const logs: { agentName: string; actionPerformed: string; status: string; timestamp: string }[] = await r.json();
      logs.forEach((l) => {
        const k = `${l.agentName}-${l.timestamp}`;
        if (seenRef.current.has(k)) return;
        seenRef.current.add(k);
        ctr.current += 1;
        setEvs((p) => [{ id: ctr.current, agent: l.agentName ?? "system", msg: l.actionPerformed, level: l.status === "failure" ? "error" : "info", ts: new Date(l.timestamp).toLocaleTimeString() }, ...p.slice(0, 79)]);
      });
    } catch {}
  }, []);

  useEffect(() => {
    if (!running && !done) return;
    loadWfs(); loadLogs();
    const t1 = setInterval(loadWfs, 2000);
    const t2 = setInterval(loadLogs, 1500);
    return () => { clearInterval(t1); clearInterval(t2); };
  }, [running, done, loadWfs, loadLogs]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      try {
        const r = await fetch(`${API}/api/demo/status`);
        if (!r.ok) return;
        const d = await r.json();
        if (d.phase === "complete") { setRunning(false); setDone(true); setStep(3); toast("All workflows completed!", "success"); }
      } catch {}
    }, 2000);
    return () => clearInterval(t);
  }, [running, toast]);

  useEffect(() => { evEnd.current?.scrollIntoView({ behavior:"smooth" }); }, [evs]);
  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior:"smooth" }); }, [msgs]);

  const doParse = async () => {
    if (!txt.trim()) return;
    setParsing(true); setStep(1);
    try {
      const r = await fetch(`${API}/api/ai/smart-intake`, { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ transcript: txt }) });
      if (!r.ok) throw new Error();
      const d: Parsed = await r.json();
      setParsed(d); setStep(2);
      toast(`AI extracted ${d.workflows.length} workflow(s)`, "success");
      await loadWfs();
    } catch { toast("Parse failed — check backend is running", "error"); }
    finally { setParsing(false); }
  };

  const doRun = async () => {
    setRunning(true); setDone(false); setStep(2); setEvs([]); seenRef.current.clear();
    try {
      const sr = await fetch(`${API}/api/demo/status`);
      const sd = await sr.json();
      if (sd.phase !== "idle") { await fetch(`${API}/api/demo/reset`, { method:"POST" }); setParsed(null); setWfs([]); }
      const r = await fetch(`${API}/api/demo/run`, { method:"POST" });
      if (!r.ok) throw new Error();
      toast("3 AI agents launched in parallel!", "success");
      await loadWfs();
    } catch { toast("Failed to start — check backend", "error"); setRunning(false); }
  };

  const doReset = async () => {
    try { await fetch(`${API}/api/demo/reset`, { method:"POST" }); } catch {}
    setParsed(null); setWfs([]); setEvs([]); setRunning(false); setDone(false); setStep(0); setTxt(""); seenRef.current.clear();
    toast("Reset done", "info");
  };

  const doChat = async () => {
    const m = inp.trim();
    if (!m || chatBusy) return;
    setInp(""); setChatBusy(true);
    setMsgs((p) => [...p, { role:"user", text:m }, { role:"ai", text:"", loading:true }]);
    try {
      const r = await fetch(`${API}/api/ai/chat`, { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ message: m }) });
      const d = await r.json();
      setMsgs((p) => [...p.slice(0,-1), { role:"ai", text: d.reply ?? "No response" }]);
    } catch {
      setMsgs((p) => [...p.slice(0,-1), { role:"ai", text:"Backend not reachable. Make sure uvicorn is running on port 8000." }]);
    } finally { setChatBusy(false); }
  };

  const comp = wfs.filter((w) => w.status === "completed").length;

  return (
    <div className="min-h-full">
      {/* ── Hero ── */}
      <div className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--surface)] px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Sparkles size={16} className="text-violet-400" />
            <div>
              <h1 className="text-lg font-bold gradient-text leading-none">NerveAI OS — Live Demo</h1>
              <p className="text-xs text-[var(--muted)] mt-0.5">Paste meeting note → AI creates workflows → agents execute</p>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button onClick={doReset} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] text-xs transition-colors">
              <RotateCcw size={12} /> Reset
            </button>
            <button onClick={doRun} disabled={running} className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition-all disabled:opacity-50 shadow-lg shadow-violet-500/20">
              {running ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
              {running ? "Running..." : "Run Full Demo"}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-5 space-y-5">

        {/* ── Step tracker ── */}
        <div className="grid grid-cols-4 gap-2">
          {STEPS.map(({ n, t, d }) => {
            const isDone = step > n - 1;
            const isActive = step === n - 1;
            return (
              <div key={n} className={`rounded-xl border p-3 transition-all duration-300 ${isDone ? "border-violet-500/40 bg-violet-500/5" : isActive ? "border-violet-500/60 bg-violet-500/10 animate-glow" : "border-[var(--border)] bg-[var(--surface)] opacity-40"}`}>
                <div className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold mb-1.5 ${isDone ? "bg-violet-500 text-white" : isActive ? "bg-violet-500/30 text-violet-300" : "bg-[var(--surface-2)] text-[var(--muted)]"}`}>
                  {isDone ? <CheckCircle size={11} /> : n}
                </div>
                <p className="text-xs font-semibold leading-tight">{t}</p>
                <p className="text-xs text-[var(--muted)] mt-0.5 leading-tight">{d}</p>
              </div>
            );
          })}
        </div>

        {/* ── Smart Intake ── */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="flex items-center gap-2 px-5 py-3.5 border-b border-[var(--border)]">
            <Brain size={14} className="text-violet-400" />
            <span className="font-semibold text-sm">Smart Intake — AI Meeting Parser</span>
            <span className="ml-auto text-xs text-[var(--muted)] bg-[var(--surface-2)] px-2 py-0.5 rounded-full">GenAI powered</span>
          </div>
          <div className="p-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {SAMPLES.map((s, i) => (
                <button key={i} onClick={() => setTxt(s)} className="text-xs px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] hover:border-violet-500/40 hover:text-violet-300 transition-all text-[var(--muted)]">
                  Sample {i + 1}
                </button>
              ))}
            </div>
            <textarea value={txt} onChange={(e) => setTxt(e.target.value)}
              placeholder="Paste meeting notes... e.g. We need to onboard Priya joining Monday, also procure 5 MacBooks for the new team"
              rows={3}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-sm resize-none focus:outline-none focus:border-violet-500 placeholder:text-[var(--muted)] transition-colors" />
            <div className="flex items-center gap-3 flex-wrap">
              <button onClick={doParse} disabled={parsing || !txt.trim()} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-all disabled:opacity-50">
                {parsing ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                {parsing ? "AI is parsing..." : "Parse with AI"}
              </button>
              {parsed && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle size={11} /> {parsed.workflows.length} workflow(s) · urgency: {parsed.urgency}</span>}
            </div>
            {parsed && (
              <div className="rounded-lg border border-green-500/20 bg-green-500/5 p-3 space-y-2 animate-slide-up">
                <p className="text-xs text-green-400 font-medium">AI Analysis Complete</p>
                <p className="text-xs text-[var(--muted)]">{parsed.summary}</p>
                {parsed.workflows.map((wf, i) => (
                  <div key={i} className="flex items-start gap-2 rounded-lg bg-[var(--surface-2)] px-3 py-2">
                    <GitBranch size={12} className="text-violet-400 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium">{wf.title}</p>
                      <p className="text-xs text-[var(--muted)]">{wf.reason}</p>
                    </div>
                    <span className="text-xs px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-300 shrink-0">{wf.type}</span>
                  </div>
                ))}
                <div className="flex gap-3 pt-1">
                  <Link href="/workflows" className="flex items-center gap-1 text-xs text-violet-400 hover:text-violet-300">View workflows <ArrowRight size={10} /></Link>
                  <span className="text-[var(--muted)]">·</span>
                  <button onClick={doRun} disabled={running} className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 disabled:opacity-50">
                    {running ? <Loader2 size={10} className="animate-spin" /> : <Play size={10} />} Run agents
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Live feed + Workflow cards ── */}
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--border)]">
              <Activity size={13} className="text-green-400" />
              <span className="font-semibold text-sm">Live Agent Activity</span>
              {running && <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse-dot" />}
              <span className="ml-auto text-xs text-[var(--muted)]">{evs.length} events</span>
            </div>
            <div className="h-64 overflow-y-auto divide-y divide-[var(--border)]">
              {evs.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-[var(--muted)] gap-2">
                  <Activity size={24} className="opacity-30" />
                  <p className="text-xs">Waiting for agent events...</p>
                  <p className="text-xs opacity-60">Click &quot;Run Full Demo&quot; to start</p>
                </div>
              ) : evs.map((ev) => (
                <div key={ev.id} className={`flex items-start gap-2 px-3 py-2 border-l-2 ${LB[ev.level] ?? "border-l-transparent"}`}>
                  <span className={`text-xs font-bold uppercase w-14 shrink-0 mt-0.5 ${AC[ev.agent] ?? "text-[var(--muted)]"}`}>{ev.agent}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs leading-relaxed">{ev.msg}</p>
                    <p className="text-xs text-[var(--muted)]">{ev.ts}</p>
                  </div>
                  {ev.level === "error" && <AlertTriangle size={10} className="text-red-400 shrink-0 mt-0.5" />}
                </div>
              ))}
              <div ref={evEnd} />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--border)]">
              <GitBranch size={13} className="text-violet-400" />
              <span className="font-semibold text-sm">Workflow Status</span>
              {wfs.length > 0 && <span className="ml-auto text-xs text-[var(--muted)]">{comp}/{wfs.length} done</span>}
            </div>
            <div className="p-3 space-y-2 h-64 overflow-y-auto">
              {wfs.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-[var(--muted)] gap-2">
                  <GitBranch size={24} className="opacity-30" />
                  <p className="text-xs">No workflows yet</p>
                  <p className="text-xs opacity-60">Parse a transcript or run the demo</p>
                </div>
              ) : (
                <>
                  {wfs.map((wf) => {
                    const d = wf.steps.filter((s) => s.status === "completed").length;
                    const pct = wf.steps.length ? Math.round((d / wf.steps.length) * 100) : 0;
                    const isDone = wf.status === "completed";
                    const isRun = wf.status === "running";
                    return (
                      <Link key={wf.id} href={`/workflows/${wf.id}`} className="block rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5 hover:border-violet-500/40 transition-all group">
                        <div className="flex items-center justify-between mb-1.5">
                          <p className="text-xs font-medium truncate group-hover:text-violet-300 transition-colors">{wf.title}</p>
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium shrink-0 ml-2 ${isDone ? "bg-green-500/10 text-green-400" : isRun ? "bg-blue-500/10 text-blue-400" : "bg-[var(--surface-3)] text-[var(--muted)]"}`}>
                            {isDone ? "done" : isRun ? "running" : wf.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1 bg-[var(--border)] rounded-full overflow-hidden">
                            <div className={`h-full rounded-full transition-all duration-700 ${isDone ? "bg-green-500" : "bg-violet-500"}`} style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-xs text-[var(--muted)] shrink-0">{pct}%</span>
                          <ChevronRight size={10} className="text-[var(--muted)] shrink-0" />
                        </div>
                      </Link>
                    );
                  })}
                  {done && (
                    <div className="rounded-lg border border-green-500/30 bg-green-500/5 p-3 text-center animate-slide-up">
                      <CheckCircle size={18} className="text-green-400 mx-auto mb-1" />
                      <p className="text-sm font-semibold text-green-400">All workflows completed!</p>
                      <p className="text-xs text-[var(--muted)] mt-0.5">AI agents handled everything autonomously</p>
                      <div className="flex justify-center gap-3 mt-2">
                        <Link href="/passports" className="text-xs text-violet-400 hover:text-violet-300">Audit trail</Link>
                        <Link href="/logs" className="text-xs text-blue-400 hover:text-blue-300">All logs</Link>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* ── AI Chat ── */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--border)]">
            <MessageSquare size={13} className="text-blue-400" />
            <span className="font-semibold text-sm">Ask NerveAI</span>
            <span className="text-xs text-[var(--muted)] ml-1">— chat with the AI about your workflows</span>
          </div>
          <div className="h-44 overflow-y-auto px-4 py-3 space-y-2">
            {msgs.map((m, i) => (
              <div key={i} className={`flex gap-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                {m.role === "ai" && (
                  <div className="w-5 h-5 rounded-full bg-violet-600/30 flex items-center justify-center shrink-0 mt-0.5">
                    <Zap size={9} className="text-violet-400" />
                  </div>
                )}
                <div className={`max-w-[80%] rounded-xl px-3 py-2 text-xs ${m.role === "user" ? "bg-violet-600/20 text-violet-100 rounded-br-sm" : "bg-[var(--surface-2)] text-[var(--foreground)] rounded-bl-sm"}`}>
                  {m.loading ? <Loader2 size={12} className="animate-spin text-[var(--muted)]" /> : m.text}
                </div>
              </div>
            ))}
            <div ref={chatEnd} />
          </div>
          <div className="px-4 py-2.5 border-t border-[var(--border)] flex gap-2">
            <input value={inp} onChange={(e) => setInp(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); doChat(); } }}
              placeholder="Ask about workflows, agents, errors... (Enter to send)"
              className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs focus:outline-none focus:border-violet-500 placeholder:text-[var(--muted)]" />
            <button onClick={doChat} disabled={chatBusy || !inp.trim()} className="px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white transition-all disabled:opacity-50">
              <Send size={13} />
            </button>
          </div>
        </div>

        {/* ── Quick nav ── */}
        <div className="flex flex-wrap gap-2 pb-2">
          <Link href="/" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--muted)] hover:text-[var(--foreground)] transition-colors">Dashboard</Link>
          <Link href="/workflows" className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"><GitBranch size={10} /> Workflows</Link>
          <Link href="/passports" className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"><ShieldCheck size={10} /> Decision Audit</Link>
          <Link href="/logs" className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"><Activity size={10} /> Observability</Link>
        </div>
      </div>
    </div>
  );
}
