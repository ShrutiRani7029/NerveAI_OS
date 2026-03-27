"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { io } from "socket.io-client";
import { ArrowLeft, CheckCircle, Clock, AlertTriangle, Loader, ShieldCheck } from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";
const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:8000";

type Step = { id: string; key: string; title: string; status: string; order: number; assigned_agent: string | null };
type Workflow = { id: string; type: string; status: string; title: string; owner_email: string | null; started_at: string; steps: Step[] };
type AgentLog = { id: string; role: string; level: string; message: string; created_at: string; payload: Record<string, unknown> };
type Passport = { id: string; decision_key: string; summary: string; reasoning: string; confidence: number; human_required: boolean; created_at: string };

const STEP_ICON: Record<string, React.ElementType> = {
  completed: CheckCircle,
  running: Loader,
  failed: AlertTriangle,
  pending: Clock,
  blocked: AlertTriangle,
};

const STEP_COLOR: Record<string, string> = {
  completed: "text-green-400 border-green-400/30 bg-green-400/5",
  running: "text-blue-400 border-blue-400/30 bg-blue-400/5",
  failed: "text-red-400 border-red-400/30 bg-red-400/5",
  pending: "text-[var(--muted)] border-[var(--border)] bg-transparent",
  blocked: "text-yellow-400 border-yellow-400/30 bg-yellow-400/5",
};

const LEVEL_COLOR: Record<string, string> = {
  info: "text-blue-400",
  warn: "text-yellow-400",
  error: "text-red-400",
  debug: "text-[var(--muted)]",
};

export default function WorkflowDetail() {
  const { id } = useParams<{ id: string }>();
  const [wf, setWf] = useState<Workflow | null>(null);
  const [logs, setLogs] = useState<AgentLog[]>([]);
  const [passports, setPassports] = useState<Passport[]>([]);
  const [tab, setTab] = useState<"steps" | "logs" | "passports">("steps");

  useEffect(() => {
    const load = async () => {
      const [wfRes, logRes, ppRes] = await Promise.all([
        fetch(`${API}/api/workflows/${id}`),
        fetch(`${API}/api/workflows/${id}/logs`),
        fetch(`${API}/api/workflows/${id}/passports`),
      ]);
      if (wfRes.ok) setWf(await wfRes.json());
      if (logRes.ok) setLogs(await logRes.json());
      if (ppRes.ok) setPassports(await ppRes.json());
    };
    load();

    const socket = io(SOCKET_URL, { path: "/socket.io", transports: ["websocket"] });
    socket.on("connect", () => socket.emit("join_workflow", { workflow_id: id }));
    socket.on("agent:log", (log: AgentLog) => setLogs((prev) => [...prev, log]));
    socket.on("audit:passport", (pp: Passport) => setPassports((prev) => [pp, ...prev]));
    return () => { socket.disconnect(); };
  }, [id]);

  if (!wf) return <div className="p-6 text-[var(--muted)]">Loading...</div>;

  const sortedSteps = [...wf.steps].sort((a, b) => a.order - b.order);

  return (
    <div className="p-6 max-w-5xl mx-auto animate-fade-in">
      <Link href="/workflows" className="flex items-center gap-1 text-sm text-[var(--muted)] hover:text-[var(--foreground)] mb-6 w-fit">
        <ArrowLeft size={14} /> Back
      </Link>

      {/* Header */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 mb-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold">{wf.title}</h1>
            <p className="text-sm text-[var(--muted)] mt-1">
              {wf.type} · {wf.owner_email ?? "no owner"} · started {new Date(wf.started_at).toLocaleString()}
            </p>
          </div>
          <span className={`text-xs px-2 py-1 rounded-full font-medium border ${
            wf.status === "running" ? "text-blue-400 border-blue-400/30 bg-blue-400/10" :
            wf.status === "completed" ? "text-green-400 border-green-400/30 bg-green-400/10" :
            "text-red-400 border-red-400/30 bg-red-400/10"
          }`}>{wf.status}</span>
        </div>

        {/* Progress bar */}
        <div className="mt-4">
          {(() => {
            const done = sortedSteps.filter((s) => s.status === "completed").length;
            const pct = sortedSteps.length ? Math.round((done / sortedSteps.length) * 100) : 0;
            return (
              <>
                <div className="flex justify-between text-xs text-[var(--muted)] mb-1">
                  <span>{done}/{sortedSteps.length} steps complete</span>
                  <span>{pct}%</span>
                </div>
                <div className="h-2 bg-[var(--border)] rounded-full">
                  <div className="h-full bg-violet-500 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                </div>
              </>
            );
          })()}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4 border-b border-[var(--border)]">
        {(["steps", "logs", "passports"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium capitalize transition-colors border-b-2 -mb-px ${
              tab === t ? "border-violet-500 text-violet-300" : "border-transparent text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            {t} {t === "logs" ? `(${logs.length})` : t === "passports" ? `(${passports.length})` : ""}
          </button>
        ))}
      </div>

      {/* Steps */}
      {tab === "steps" && (
        <div className="space-y-2">
          {sortedSteps.map((step, i) => {
            const Icon = STEP_ICON[step.status] ?? Clock;
            return (
              <div key={step.id} className={`flex items-center gap-4 rounded-xl border px-5 py-4 ${STEP_COLOR[step.status] ?? ""}`}>
                <div className="flex items-center gap-3 flex-1">
                  <span className="text-xs text-[var(--muted)] w-5 text-right">{i + 1}</span>
                  <Icon size={16} className={step.status === "running" ? "animate-spin" : ""} />
                  <div>
                    <p className="text-sm font-medium">{step.title}</p>
                    <p className="text-xs text-[var(--muted)]">{step.assigned_agent ?? "unassigned"}</p>
                  </div>
                </div>
                <span className="text-xs capitalize">{step.status}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Logs */}
      {tab === "logs" && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="divide-y divide-[var(--border)] max-h-[500px] overflow-y-auto">
            {logs.length === 0 ? (
              <div className="px-5 py-10 text-center text-[var(--muted)] text-sm">No logs yet.</div>
            ) : (
              [...logs].reverse().map((log) => (
                <div key={log.id} className="px-5 py-3 flex items-start gap-3 animate-slide-in">
                  <span className={`text-xs font-mono font-bold uppercase w-10 shrink-0 ${LEVEL_COLOR[log.level] ?? ""}`}>{log.level}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm">{log.message}</p>
                    <p className="text-xs text-[var(--muted)] mt-0.5">{log.role} · {new Date(log.created_at).toLocaleTimeString()}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Passports */}
      {tab === "passports" && (
        <div className="space-y-3">
          {passports.length === 0 ? (
            <div className="text-center py-10 text-[var(--muted)] text-sm">No decision passports yet.</div>
          ) : (
            passports.map((pp) => (
              <div key={pp.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={16} className="text-violet-400" />
                    <p className="font-medium text-sm">{pp.summary}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-[var(--muted)]">{pp.confidence}% confidence</span>
                    {pp.human_required && (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-yellow-400/10 text-yellow-400 border border-yellow-400/20">Human required</span>
                    )}
                  </div>
                </div>
                <p className="text-xs text-[var(--muted)] font-mono">{pp.decision_key}</p>
                <p className="text-sm text-[var(--muted)] mt-2">{pp.reasoning}</p>
                <p className="text-xs text-[var(--muted)] mt-2">{new Date(pp.created_at).toLocaleString()}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
