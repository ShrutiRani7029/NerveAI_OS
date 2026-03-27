"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, LayoutDashboard, GitBranch, ShieldCheck, Zap, ChevronLeft, ChevronRight, Play } from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

export default function Sidebar() {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [counts, setCounts] = useState({ workflows: 0, running: 0 });

  useEffect(() => {
    const load = async () => {
      try {
        const r = await fetch(`${API}/api/workflows`);
        if (!r.ok) return;
        const wfs: { status: string }[] = await r.json();
        setCounts({ workflows: wfs.length, running: wfs.filter((w) => w.status === "running").length });
      } catch { /* ignore */ }
    };
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, []);

  const nav = [
    { href: "/",          icon: LayoutDashboard, label: "Dashboard",     badge: null },
    { href: "/demo",      icon: Play,            label: "Live Demo",     badge: "✨" },
    { href: "/workflows", icon: GitBranch,       label: "Workflows",     badge: counts.workflows || null },
    { href: "/logs",      icon: Activity,        label: "Observability", badge: counts.running > 0 ? counts.running : null },
    { href: "/passports", icon: ShieldCheck,     label: "Decision Audit", badge: null },
  ];

  return (
    <aside
      className={`shrink-0 flex flex-col border-r border-[var(--border)] bg-[var(--surface)] h-full transition-all duration-300 ${
        collapsed ? "w-14" : "w-56"
      }`}
    >
      {/* Logo */}
      <div className={`flex items-center border-b border-[var(--border)] ${collapsed ? "justify-center px-0 py-5" : "gap-2 px-4 py-5"}`}>
        <div className="w-7 h-7 rounded-lg bg-violet-600 flex items-center justify-center shrink-0 animate-glow">
          <Zap size={14} className="text-white" />
        </div>
        {!collapsed && (
          <div>
            <span className="font-bold text-sm tracking-wide gradient-text">NerveAI</span>
            <span className="text-xs text-[var(--muted)] block -mt-0.5">OS Platform</span>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-2 py-4 space-y-0.5">
        {nav.map(({ href, icon: Icon, label, badge }) => {
          const active = path === href || (href !== "/" && path.startsWith(href));
          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              className={`flex items-center gap-3 px-2.5 py-2.5 rounded-lg text-sm transition-all duration-150 relative group ${
                active
                  ? "bg-violet-600/15 text-violet-300 font-medium"
                  : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-2)]"
              }`}
            >
              {active && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-violet-500 rounded-r-full" />
              )}
              <Icon size={16} className="shrink-0" />
              {!collapsed && <span className="flex-1">{label}</span>}
              {!collapsed && badge != null && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium min-w-[20px] text-center ${
                  active ? "bg-violet-500/20 text-violet-300" : "bg-[var(--surface-3)] text-[var(--muted-2)]"
                }`}>
                  {badge}
                </span>
              )}
              {collapsed && badge != null && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-violet-500" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className={`border-t border-[var(--border)] ${collapsed ? "px-2 py-3" : "px-4 py-4"}`}>
        {!collapsed && (
          <a
            href="http://localhost:8000/docs"
            target="_blank"
            rel="noreferrer"
            className="block text-xs text-[var(--muted)] hover:text-violet-400 transition-colors mb-3"
          >
            API Docs ↗
          </a>
        )}
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center justify-center w-full p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-2)] transition-colors"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>
      </div>
    </aside>
  );
}
