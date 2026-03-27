"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, CheckCircle, Filter, RefreshCw } from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

type ObsLog = {
  workflowId: string;
  stepName: string | null;
  agentName: string | null;
  actionPerformed: string;
  decisionTaken: string | null;
  reason: string | null;
  confidenceScore: number | null;
  assignedUser: string | null;
  timestamp: string;
  status: "success" | "failure";
  errorMessage: string | null;
  rootCause: string | null;
  recoveryActionTaken: string | null;
};

const AGENTS = ["orchestrator", "data", "decision", "action", "verification", "recovery", "debate", "risk"];

const AGENT_COLOR: Record<string, string> = {
  orchestrator: "text-violet-400 bg-violet-400/10",
  data: "text-cyan-400 bg-cyan-400/10",
  decision: "text-blue-400 bg-blue-400/10",
  action: "text-orange-400 bg-orange-400/10",
  verification: "text-green-400 bg-green-400/10",
  recovery: "text-red-400 bg-red-400/10",
  debate: "text-pink-400 bg-pink-400/10",
  risk: "text-yellow-400 bg-yellow-400/10",
};

export default function LogsPage() {
  const [logs, setLogs] = useState<ObsLog[]>([]);
  const [agent, setAgent] = useState("");
  const [status, setStatus] = useState("");
  const [workflowId, setWorkflowId] = useState("");
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(new Date());

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (agent) p.set("agent", agent);
    if (status) p.set("status", status);
    if (workflowId.trim()) p.set("workflow_id", workflowId.trim());
    p.set("limit", "200");
    return p.toString();
  }, [agent, status, workflowId]);

  const pull = async () => {
    const res = await fetch(`${API}/api/observability/logs?${query}`, { cache: "no-store" });
    if (res.ok) setLogs(await res.json());
    setLoading(false);
    setLastRefresh(new Date());
  };

  useEffect(() => {
    setLoading(true);
    pull();
    const t = setInterval(pull, 4000);
    return () => clearInterval(t);
  }, [query]);

  const failures = logs.filter((l) => l.status === "failure").length;
  const successes = logs.filter((l) => l.status === "success").length;

  return (
    <div className="p-6 max-w-6xl mx-auto animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Observability</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Live agent event stream · refreshed {lastRefresh.toLocaleTimeString()}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse-dot" />
          <span className="text-xs text-[var(--muted)]">Live</span>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 flex items-center gap-3">
          <Activity size={18} className="text-violet-400" />
          <div>
            <p className="text-xl font-bold">{logs.length}</p>
            <p className="text-xs text-[var(--muted)]">Total events</p>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 flex items-center gap-3">
          <CheckCircle size={18} className="text-green-400" />
          <div>
            <p className="text-xl font-bold">{successes}</p>
            <p className="text-xs text-[var(--muted)]">Successes</p>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 flex items-center gap-3">
          <AlertTriangle size={18} className="text-red-400" />
          <div>
            <p className="text-xl font-bold">{failures}</p>
            <p className="text-xs text-[var(--muted)]">Failures</p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-5 p-4 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex items-center gap-2 text-[var(--muted)]">
          <Filter size={14} />
          <span className="text-xs font-medium">Filters</span>
        </div>
        <select
          value={agent}
          onChange={(e) => setAgent(e.target.value)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs focus:outline-none focus:border-violet-500"
        >
          <option value="">All agents</option>
          {AGENTS.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs focus:outline-none focus:border-violet-500"
        >
          <option value="">All statuses</option>
          <option value="success">Success</option>
          <option value="failure">Failure</option>
        </select>
        <input
          value={workflowId}
          onChange={(e) => setWorkflowId(e.target.value)}
          placeholder="Filter by workflow ID..."
          className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs focus:outline-none focus:border-violet-500 w-64"
        />
        {(agent || status || workflowId) && (
          <button
            onClick={() => { setAgent(""); setStatus(""); setWorkflowId(""); }}
            className="text-xs text-[var(--muted)] hover:text-[var(--foreground)] flex items-center gap-1"
          >
            <RefreshCw size={12} /> Clear
          </button>
        )}
      </div>

      {/* Table */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
                <th className="text-left px-4 py-3 font-medium">Time</th>
                <th className="text-left px-4 py-3 font-medium">Agent</th>
                <th className="text-left px-4 py-3 font-medium">Action</th>
                <th className="text-left px-4 py-3 font-medium">Decision</th>
                <th className="text-left px-4 py-3 font-medium">Confidence</th>
                <th className="text-left px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-[var(--muted)]">Loading...</td></tr>
              ) : logs.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-[var(--muted)]">No logs match your filters.</td></tr>
              ) : (
                logs.map((log, i) => (
                  <tr key={i} className="hover:bg-[var(--surface-2)] transition-colors group">
                    <td className="px-4 py-3 text-xs text-[var(--muted)] whitespace-nowrap font-mono">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-3">
                      {log.agentName ? (
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${AGENT_COLOR[log.agentName] ?? "text-zinc-400 bg-zinc-400/10"}`}>
                          {log.agentName}
                        </span>
                      ) : <span className="text-[var(--muted)]">—</span>}
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="truncate text-xs">{log.actionPerformed}</p>
                      {log.rootCause && (
                        <p className="text-xs text-red-400 truncate mt-0.5">↳ {log.rootCause}</p>
                      )}
                      {log.recoveryActionTaken && (
                        <p className="text-xs text-green-400 truncate mt-0.5">✓ {log.recoveryActionTaken}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="text-xs text-[var(--muted)] truncate">{log.decisionTaken ?? "—"}</p>
                    </td>
                    <td className="px-4 py-3">
                      {log.confidenceScore != null ? (
                        <div className="flex items-center gap-2">
                          <div className="w-12 h-1.5 bg-[var(--border)] rounded-full">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${log.confidenceScore}%`,
                                background: log.confidenceScore >= 80 ? "#22c55e" : log.confidenceScore >= 50 ? "#f59e0b" : "#ef4444",
                              }}
                            />
                          </div>
                          <span className="text-xs text-[var(--muted)]">{log.confidenceScore}%</span>
                        </div>
                      ) : <span className="text-[var(--muted)]">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      {log.status === "success" ? (
                        <span className="flex items-center gap-1 text-xs text-green-400">
                          <CheckCircle size={12} /> ok
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-xs text-red-400">
                          <AlertTriangle size={12} /> fail
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
