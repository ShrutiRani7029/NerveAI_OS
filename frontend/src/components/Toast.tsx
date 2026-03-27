"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { CheckCircle, AlertTriangle, Info, X } from "lucide-react";

type ToastType = "success" | "error" | "info";
type Toast = { id: number; msg: string; type: ToastType; leaving?: boolean };

const Ctx = createContext<(msg: string, type?: ToastType) => void>(() => {});

export function useToast() { return useContext(Ctx); }

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((p) => p.map((t) => t.id === id ? { ...t, leaving: true } : t));
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 280);
  }, []);

  const push = useCallback((msg: string, type: ToastType = "info") => {
    const id = ++counter.current;
    setToasts((p) => [...p, { id, msg, type }]);
    setTimeout(() => dismiss(id), 3500);
  }, [dismiss]);

  const ICON = { success: CheckCircle, error: AlertTriangle, info: Info };
  const COLOR = {
    success: "border-green-500/30 bg-green-500/10 text-green-300",
    error: "border-red-500/30 bg-red-500/10 text-red-300",
    info: "border-violet-500/30 bg-violet-500/10 text-violet-300",
  };

  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => {
          const Icon = ICON[t.type];
          return (
            <div
              key={t.id}
              className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-medium shadow-2xl pointer-events-auto glass
                ${COLOR[t.type]} ${t.leaving ? "animate-toast-out" : "animate-toast-in"}`}
            >
              <Icon size={15} className="shrink-0" />
              <span>{t.msg}</span>
              <button onClick={() => dismiss(t.id)} className="ml-1 opacity-60 hover:opacity-100">
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
