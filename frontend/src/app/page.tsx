"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { GitBranch, Activity, AlertTriangle, CheckCircle, Clock, Loader2, Zap, TrendingUp, ArrowRight } from "lucide-react";
import { useToast } from "@/components/Toast";
import { SkeletonStat, SkeletonRow } from "@/components/Skeleton";

const API = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

type Workflow = {
  id: string; type: string; status: string; title: string;
  owner_email: string | null; started_at: string;
  steps: { status: string }[];
};
type ObsLog = { status: string; agentName: string | null; timestamp: string; actionPerformed: string };

const STATUS_STYLE: Record<string, string> = {
  running:   "text-blue-400 bg-blue-400/10 border-blue-400/20",
  completed: "text-green-400 bg-green-400/10 border-green-400/20",
  failed:    "text-red-400 bg-red-400/10 border-red-400/20",
  paused:    "text-yellow-400 bg-yellow-400/10 border-yellow-400/20",
};
const TYPE_STYLE: Record<string, string> = {
  onboarding:  "text-violet-300 bg-violet-500/10",
  procurement: "text-cyan-300 bg-cyan-500/10",
  contract:    "text-orange-300 bg-orange-500/10",
};
const AGENT_DOT: Record<string, string> = {
  orchestrator: "bg-violet-400", data: "bg-cyan-400", decision: "bg-blue-400",
  action: "bg-orange-400", verification: "bg-green-400", recovery: "bg-red-400",
  debate: "bg-pink-400", risk: "bg-yellow-400",
};

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const start = prev.current;
    const diff = value - start;
    if (diff === 0) return;
    const steps = 20;
    let i = 0;
    const t = setInterval(() => {
      i++;
      setDisplay(Math.round(start + (diff * i) / steps));
      if (i >= steps) { clearInterval(t); prev.current = value; }
    }, 16);
    return () => clearInterval(t);
  }, [value]);
  return <>{display}</>;
}

function SLATimer({ startedAt, slaSec = 1200 }: { startedAt: string; slaSec?: number }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const calc = () => setElapsed(Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
    calc();
    const t = setInterval(calc, 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  const pct = Math.min((elapsed / slaSec) * 100, 100);
  const remaining = Math.max(slaSec - elapsed, 0);
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const color = pct > 90 ? "bg-red-500" : pct > 70 ? "bg-yellow-500" : "bg-green-500";
  return (
    <div className="flex items-center gap-2">
      <div className="w-12 h-1 bg-[var(--border)] rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className={`text-xs font-mono ${pct > 90 ? "text-red-400" : "text-[var(--muted)]"}`}>
        {mins}:{secs.toString().padStart(2, "0")}
      </span>
    </div>
  );
}

export default function Dashboard() {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [logs, setLogs] = useState<ObsLog[]>([]);
  const [seeding, setSeeding] = useState(false);
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  const fetchData = async () => {
    const [wfRes, logRes] = await Promise.all([
      fetch(`${API}/api/workflows`),
      fetch(`${API}/api/observability/logs?limit=30`),
    ]);
    if (wfRes.ok) setWorkflows(await wfRes.json());
    if (logRes.ok) setLogs(await logRes.json());
    setLoading(false);
  };

  useEffect(() => {
    fetchData();
    const t = setInterval(fetchData, 5000);
    return () => clearInterval(t);
  }, []);

  const seed = async () => {
    setSeeding(true);
    const r = await fetch(`${API}/api/seed`, { method: "POST" });
    const data = await r.json();
    if (data.seeded) toast("Demo data seeded — 2 workflows created", "success");
    else toast("Demo data already exists", "info");
    await fetchData();
    setSeeding(false);
  };

  const running   = workflows.filter((w) => w.status === "running").length;
  const completed = workflows.filter((w) => w.status === "completed").length;
  const errors    = logs.filter((l) => l.status === "failure").length;

  const stats = [
    { label: "Total Workflows", value: workflows.length, icon: GitBranch,    color: "text-violet-400", bg: "bg-violet-500/10", glow: "shadow-violet-500/10" },
    { label: "Running Now",     value: running,           icon: Zap,          color: "text-blue-400",   bg: "bg-blue-500/10",   glow: "shadow-blue-500/10" },
    { label: "Completed",       value: completed,         icon: TrendingUp,   color: "text-green-400",  bg: "bg-green-500/10",  glow: "shadow-green-500/10" },
    { label: "Recent Errors",   value: errors,            icon: AlertTriangle, color: "text-red-400",   bg: "bg-red-500/10",    glow: "shadow-red-500/10" },
  ];

  return (
    <div className="p-6 max-w-6xl mx-auto animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            {running > 0
              ? <><span className="text-blue-400 font-medium">{running} workflow{running > 1 ? "s" : ""} running</span> · live updates every 5s</>
              : "Real-time overview of your autonomous workflows"}
          </p>
        </div>
        <button
          onClick={seed}
          disabled={seeding}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 active:scale-95 text-white text-sm font-medium transition-all disabled:opacity-50 shadow-lg shadow-violet-500/20"
        >
          {seeding ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
          Seed Demo
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8 stagger">
        {loading
          ? Array(4).fill(0).map((_, i) => <SkeletonStat key={i} />)
          : stats.map(({ label, value, icon: Icon, color, bg, glow }) => (
            <div key={label} className={`rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 flex items-center gap-4 glow-card shadow-lg ${glow} animate-slide-up`}>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${bg} ${color}`}>
                <Icon size={18} />
              </div>
              <div>
                <p className={`text-2xl font-bold animate-count ${color}`}>
                  <AnimatedNumber value={value} />
                </p>
                <p className="text-xs text-[var(--muted)] mt-0.5">{label}</p>
              </div>
            </div>
          ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Workflows panel */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden glow-card">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <GitBranch size={14} className="text-violet-400" />
              <h2 className="font-semibold text-sm">Active Workflows</h2>
            </div>
            <Link href="/workflows" className="flex items-center gap-1 text-xs text-violet-400 hover:text-violet-300 transition-colors">
              View all <ArrowRight size={11} />
            </Link>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {loading
              ? Array(3).fill(0).map((_, i) => <SkeletonRow key={i} />)
              : workflows.length === 0
              ? (
                <div className="px-5 py-10 text-center">
                  <GitBranch size={32} className="mx-auto mb-3 text-[var(--muted)] opacity-40" />
                  <p className="text-sm text-[var(--muted)]">No workflows yet.</p>
                  <button onClick={seed} className="mt-2 text-xs text-violet-400 hover:text-violet-300 underline underline-offset-2">
                    Seed demo data
                  </button>
                </div>
              )
              : workflows.slice(0, 6).map((wf) => {
                const done = wf.steps.filter((s) => s.status === "completed").length;
                const pct  = wf.steps.length ? Math.round((done / wf.steps.length) * 100) : 0;
                return (
                  <Link key={wf.id} href={`/workflows/${wf.id}`}
                    className="flex items-center gap-4 px-5 py-3.5 hover:bg-[var(--surface-2)] transition-colors group">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1.5">
                        <p className="text-sm font-medium truncate group-hover:text-violet-300 transition-colors">{wf.title}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${TYPE_STYLE[wf.type] ?? "text-zinc-400 bg-zinc-500/10"}`}>{wf.type}</span>
                        <span className={`text-xs px-1.5 py-0.5 rounded border font-medium ${STATUS_STYLE[wf.status] ?? ""}`}>{wf.status}</span>
                        {wf.status === "running" && <SLATimer startedAt={wf.started_at} />}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs text-[var(--muted)] mb-1.5">{pct}%</p>
                      <div className="w-20 h-1.5 bg-[var(--border)] rounded-full overflow-hidden">
                        <div className="h-full bg-violet-500 rounded-full animate-progress" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </Link>
                );
              })}
          </div>
        </div>

        {/* Live feed */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden glow-card">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <Activity size={14} className="text-green-400" />
              <h2 className="font-semibold text-sm">Live Agent Feed</h2>
              <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse-dot" />
            </div>
            <Link href="/logs" className="flex items-center gap-1 text-xs text-violet-400 hover:text-violet-300 transition-colors">
              View all <ArrowRight size={11} />
            </Link>
          </div>
          <div className="divide-y divide-[var(--border)] max-h-[340px] overflow-y-auto">
            {loading
              ? Array(4).fill(0).map((_, i) => <SkeletonRow key={i} />)
              : logs.length === 0
              ? (
                <div className="px-5 py-10 text-center">
                  <Activity size={32} className="mx-auto mb-3 text-[var(--muted)] opacity-40" />
                  <p className="text-sm text-[var(--muted)]">No agent events yet.</p>
                </div>
              )
              : logs.map((log, i) => (
                <div key={i} className="flex items-start gap-3 px-5 py-3 hover:bg-[var(--surface-2)] transition-colors animate-slide-up" style={{ animationDelay: `${i * 20}ms` }}>
                  <div className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${AGENT_DOT[log.agentName ?? ""] ?? "bg-[var(--muted)]"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs truncate">{log.actionPerformed}</p>
                    <p className="text-xs text-[var(--muted)] mt-0.5">
                      {log.agentName ?? "—"} · {new Date(log.timestamp).toLocaleTimeString()}
                    </p>
                  </div>
                  {log.status === "failure"
                    ? <AlertTriangle size={12} className="text-red-400 mt-0.5 shrink-0" />
                    : <CheckCircle size={12} className="text-green-400/50 mt-0.5 shrink-0" />}
                </div>
              ))}
          </div>
        </div>
      </div>

      {/* Quick actions bar */}
      <div className="mt-6 flex items-center gap-3 p-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
        <span className="text-xs text-[var(--muted)] font-medium">Quick actions</span>
        <div className="flex gap-2 flex-wrap">
          <Link href="/workflows" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-3)] hover:bg-violet-600/20 hover:text-violet-300 text-xs text-[var(--muted-2)] transition-all border border-[var(--border)] hover:border-violet-500/30">
            <GitBranch size={11} /> New workflow
          </Link>
          <Link href="/logs" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-3)] hover:bg-[var(--surface)] text-xs text-[var(--muted-2)] transition-all border border-[var(--border)]">
            <Activity size={11} /> View logs
          </Link>
          <Link href="/passports" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-3)] hover:bg-[var(--surface)] text-xs text-[var(--muted-2)] transition-all border border-[var(--border)]">
            <Clock size={11} /> Audit trail
          </Link>
        </div>
      </div>
    </div>
  );
}
