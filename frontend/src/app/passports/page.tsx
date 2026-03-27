"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, AlertCircle, ChevronDown, ChevronUp } from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

type Workflow = { id: string; title: string; type: string };
type Passport = {
  id: string;
  workflow_id: string;
  decision_key: string;
  summary: string;
  reasoning: string;
  confidence: number;
  human_required: boolean;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  created_at: string;
};

export default function PassportsPage() {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [passports, setPassports] = useState<Passport[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const wfRes = await fetch(`${API}/api/workflows`);
      if (!wfRes.ok) { setLoading(false); return; }
      const wfs: Workflow[] = await wfRes.json();
      setWorkflows(wfs);

      const all: Passport[] = [];
      await Promise.all(
        wfs.map(async (wf) => {
          const r = await fetch(`${API}/api/workflows/${wf.id}/passports`);
          if (r.ok) all.push(...(await r.json()));
        })
      );
      all.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setPassports(all);
      setLoading(false);
    };
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, []);

  const wfMap = Object.fromEntries(workflows.map((w) => [w.id, w]));
  const humanRequired = passports.filter((p) => p.human_required).length;
  const avgConf = passports.length
    ? Math.round(passports.reduce((s, p) => s + p.confidence, 0) / passports.length)
    : 0;

  return (
    <div className="p-6 max-w-5xl mx-auto animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Decision Audit</h1>
        <p className="text-sm text-[var(--muted)] mt-1">Full audit trail of every AI decision made across all workflows</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 flex items-center gap-3">
          <ShieldCheck size={18} className="text-violet-400" />
          <div>
            <p className="text-xl font-bold">{passports.length}</p>
            <p className="text-xs text-[var(--muted)]">Total decisions</p>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 flex items-center gap-3">
          <AlertCircle size={18} className="text-yellow-400" />
          <div>
            <p className="text-xl font-bold">{humanRequired}</p>
            <p className="text-xs text-[var(--muted)]">Human review needed</p>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-green-400/10 flex items-center justify-center">
            <span className="text-green-400 font-bold text-sm">{avgConf}%</span>
          </div>
          <div>
            <p className="text-xl font-bold">{avgConf}%</p>
            <p className="text-xs text-[var(--muted)]">Avg confidence</p>
          </div>
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="text-center py-20 text-[var(--muted)]">Loading...</div>
      ) : passports.length === 0 ? (
        <div className="text-center py-20 text-[var(--muted)]">
          <ShieldCheck size={40} className="mx-auto mb-3 opacity-30" />
          <p>No decision passports yet. Create and run a workflow to see audit records.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {passports.map((pp) => {
            const wf = wfMap[pp.workflow_id];
            const open = expanded === pp.id;
            const confColor = pp.confidence >= 80 ? "text-green-400" : pp.confidence >= 50 ? "text-yellow-400" : "text-red-400";
            return (
              <div key={pp.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                <button
                  onClick={() => setExpanded(open ? null : pp.id)}
                  className="w-full flex items-center gap-4 px-5 py-4 hover:bg-[var(--surface-2)] transition-colors text-left"
                >
                  <ShieldCheck size={16} className="text-violet-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm">{pp.summary}</p>
                    <p className="text-xs text-[var(--muted)] mt-0.5">
                      {pp.decision_key} · {wf?.title ?? pp.workflow_id.slice(0, 8)} · {new Date(pp.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`text-sm font-bold ${confColor}`}>{pp.confidence}%</span>
                    {pp.human_required && (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-yellow-400/10 text-yellow-400 border border-yellow-400/20">
                        Human
                      </span>
                    )}
                    {open ? <ChevronUp size={14} className="text-[var(--muted)]" /> : <ChevronDown size={14} className="text-[var(--muted)]" />}
                  </div>
                </button>

                {open && (
                  <div className="px-5 pb-5 border-t border-[var(--border)] pt-4 space-y-4 animate-slide-in">
                    <div>
                      <p className="text-xs text-[var(--muted)] mb-1 font-medium uppercase tracking-wide">Reasoning</p>
                      <p className="text-sm">{pp.reasoning}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs text-[var(--muted)] mb-1 font-medium uppercase tracking-wide">Inputs</p>
                        <pre className="text-xs bg-[var(--surface-2)] rounded-lg p-3 overflow-x-auto text-[var(--foreground)]">
                          {JSON.stringify(pp.inputs, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <p className="text-xs text-[var(--muted)] mb-1 font-medium uppercase tracking-wide">Outputs</p>
                        <pre className="text-xs bg-[var(--surface-2)] rounded-lg p-3 overflow-x-auto text-[var(--foreground)]">
                          {JSON.stringify(pp.outputs, null, 2)}
                        </pre>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
