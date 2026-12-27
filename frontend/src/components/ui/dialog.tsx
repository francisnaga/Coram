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
        <Radix.Overlay className="sheet-shade fixed inset-0 z-[100] bg-black/45 backdrop-blur-xs" />
        <Radix.Content
          ref={panel}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={`sheet fixed inset-x-0 bottom-0 z-[101] max-h-[92dvh] overflow-y-auto rounded-t-lg border border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}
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
          <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2 px-4 pb-1 pt-1 sm:pt-4">
            <Radix.Close aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full border border-foreground/10 bg-foreground/[0.06] transition-transform active:scale-90"><X className="h-5 w-5" /></Radix.Close>
            <div className="min-w-0 text-center">
              <Radix.Title className="text-lg font-semibold">{title}</Radix.Title>
              {description && <Radix.Description className="mt-0.5 text-sm text-muted-foreground">{description}</Radix.Description>}
            </div>
          </div>
          <div className="px-5 py-5">{children}</div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
