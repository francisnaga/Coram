'use client';

import { useRef } from 'react';
import { Dialog as Radix } from 'radix-ui';
import { X } from 'lucide-react';

/** Accessible modal: a bottom sheet on phones that can be dragged down to close. */
export function Modal({ open, onClose, title, description, children, wide }: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);

  const move = (y: number) => {
    if (start.current === null || !panel.current) return;
    panel.current.style.transform = `translateY(${Math.max(0, y - start.current)}px)`;
  };
  const end = (y: number) => {
    if (start.current === null) return;
    const far = y - start.current > 80;
    start.current = null;
    if (far) onClose();
    else if (panel.current) panel.current.style.transform = '';
  };

  return (
    <Radix.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Radix.Portal>
        <Radix.Overlay className="sheet-shade fixed inset-0 z-[100] bg-black/60" />
        <Radix.Content
          ref={panel}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={`sheet fixed inset-x-0 bottom-0 z-[101] max-h-[92dvh] overflow-y-auto rounded-t-3xl border border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}
        >
          <div
            className="flex touch-none justify-center pb-1 pt-3 sm:hidden"
            onPointerDown={(e) => { start.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={(e) => move(e.clientY)}
            onPointerUp={(e) => end(e.clientY)}
            onPointerCancel={() => end(0)}
          >
            <span className="h-1.5 w-10 rounded-full bg-input" />
          </div>
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-3">
            <div>
              <Radix.Title className="text-xl font-semibold">{title}</Radix.Title>
              {description && <Radix.Description className="mt-1 text-sm text-muted-foreground">{description}</Radix.Description>}
            </div>
            <Radix.Close aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-5 w-5" /></Radix.Close>
          </div>
          <div className="px-5 py-5">{children}</div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
