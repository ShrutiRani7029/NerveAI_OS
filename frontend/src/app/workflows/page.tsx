"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, GitBranch, Loader2, X } from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

type Workflow = {
  id: string;
  type: string;
  status: string;
  title: string;
  owner_email: string | null;
  started_at: string;
  sla_seconds: number;
  steps: { status: string; title: string; assigned_agent: string | null }[];
};

const STATUS_COLOR: Record<string, string> = {
  running: "text-blue-400 bg-blue-400/10 border-blue-400/20",
  completed: "text-green-400 bg-green-400/10 border-green-400/20",
  failed: "text-red-400 bg-red-400/10 border-red-400/20",
  paused: "text-yellow-400 bg-yellow-400/10 border-yellow-400/20",
};

const TYPE_OPTIONS = ["onboarding", "procurement", "contract"];

export default function WorkflowsPage() {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ type: "onboarding", title: "", owner_email: "" });

  const fetch_ = async () => {
    const res = await fetch(`${API}/api/workflows`);
    if (res.ok) setWorkflows(await res.json());
    setLoading(false);
  };

  useEffect(() => {
    fetch_();
    const t = setInterval(fetch_, 5000);
    return () => clearInterval(t);
  }, []);

  const create = async () => {
    if (!form.title.trim()) return;
    setCreating(true);
    await fetch(`${API}/api/workflows`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: form.type, title: form.title, owner_email: form.owner_email || null }),
    });
    setShowCreate(false);
    setForm({ type: "onboarding", title: "", owner_email: "" });
    await fetch_();
    setCreating(false);
  };

  return (
    <div className="p-6 max-w-5xl mx-auto animate-fade-in">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold">Workflows</h1>
          <p className="text-sm text-[var(--muted)] mt-1">{workflows.length} total workflows</p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors"
        >
          <Plus size={14} /> New Workflow
        </button>
      </div>

      {/* Create modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl animate-slide-in">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-semibold">Create Workflow</h2>
              <button onClick={() => setShowCreate(false)} className="text-[var(--muted)] hover:text-[var(--foreground)]">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-xs text-[var(--muted)] mb-1 block">Type</label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-violet-500"
                >
                  {TYPE_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-[var(--muted)] mb-1 block">Title</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Onboard Alice Smith"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-violet-500"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--muted)] mb-1 block">Owner Email (optional)</label>
                <input
                  value={form.owner_email}
                  onChange={(e) => setForm({ ...form, owner_email: e.target.value })}
                  placeholder="hr@company.com"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-violet-500"
                />
              </div>
              <button
                onClick={create}
                disabled={creating || !form.title.trim()}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors disabled:opacity-50"
              >
                {creating ? <Loader2 size={14} className="animate-spin" /> : null}
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="text-center py-20 text-[var(--muted)]">Loading...</div>
      ) : workflows.length === 0 ? (
        <div className="text-center py-20 text-[var(--muted)]">
          <GitBranch size={40} className="mx-auto mb-3 opacity-30" />
          <p>No workflows yet. Create one or seed demo data from the dashboard.</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {workflows.map((wf) => {
            const done = wf.steps.filter((s) => s.status === "completed").length;
            const pct = wf.steps.length ? Math.round((done / wf.steps.length) * 100) : 0;
            return (
              <Link
                key={wf.id}
                href={`/workflows/${wf.id}`}
                className="flex items-center gap-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-4 hover:border-violet-500/40 hover:bg-[var(--surface-2)] transition-all"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="font-medium text-sm">{wf.title}</p>
                    <span className={`text-xs px-1.5 py-0.5 rounded border font-medium ${STATUS_COLOR[wf.status] ?? ""}`}>{wf.status}</span>
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    {wf.type} · {wf.owner_email ?? "no owner"} · {new Date(wf.started_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs text-[var(--muted)] mb-1">{done}/{wf.steps.length} steps · {pct}%</p>
                  <div className="w-24 h-1.5 bg-[var(--border)] rounded-full">
                    <div className="h-full bg-violet-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
