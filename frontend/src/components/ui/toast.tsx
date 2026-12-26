'use client';

import { createContext, useCallback, useContext, useState } from 'react';

type Action = { label: string; run: () => void };
type Toast = { id: number; message: string; tone: 'success' | 'error'; action?: Action };
const ToastContext = createContext<(message: string, tone?: Toast['tone'], action?: Action) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone: Toast['tone'] = 'success', action?: Action) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current.slice(-2), { id, message, tone, action }]);
    setTimeout(() => setToasts((current) => current.filter((item) => item.id !== id)), action ? 10_000 : 6000);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-24 z-[200] lg:bottom-4 flex flex-col items-center gap-2 sm:left-auto sm:items-end">
        {toasts.map((toast) => (
          <p key={toast.id} role={toast.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto max-w-sm rounded-lg border bg-card px-4 py-3 text-sm shadow-lg ${toast.tone === 'error' ? 'border-destructive text-destructive' : 'border-success text-foreground'}`}>
            {toast.message}
            {toast.action && (
              <button type="button" className="ml-4 font-semibold text-primary underline" onClick={() => { toast.action!.run(); setToasts((all) => all.filter((item) => item.id !== toast.id)); }}>
                {toast.action.label}
              </button>
            )}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
