'use client';

import { createContext, useCallback, useContext, useState } from 'react';

type Action = { label: string; run: () => unknown };
type Toast = { id: number; message: string; tone: 'success' | 'error'; action?: Action };
const ToastContext = createContext<(message: string, tone?: Toast['tone'], action?: Action) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const drop = useCallback((id: number) => setToasts((current) => current.filter((item) => item.id !== id)), []);
  const push = useCallback((message: string, tone: Toast['tone'] = 'success', action?: Action) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current.slice(-2), { id, message, tone, action }]);
    setTimeout(() => drop(id), action ? 9000 : 5000);
  }, [drop]);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[200] flex flex-col items-center gap-2 sm:left-auto sm:items-end lg:bottom-4">
        {toasts.map((toast) => (
          <div key={toast.id} role={toast.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex max-w-sm items-center gap-3 rounded-lg border border-l-4 bg-card px-4 py-3 text-sm shadow-lg ${toast.tone === 'error' ? 'border-destructive/40 border-l-destructive text-destructive' : 'border-success/40 border-l-success text-foreground'}`}>
            <span>{toast.message}</span>
            {toast.action && (
              <button type="button" className="-my-2 h-10 shrink-0 px-2 font-semibold text-primary" onClick={() => { drop(toast.id); void toast.action!.run(); }}>
                {toast.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
