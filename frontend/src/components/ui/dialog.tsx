'use client';

import { Dialog as Radix } from 'radix-ui';
import { X } from 'lucide-react';

/** Accessible modal: focus trap, Escape to close, scroll lock and focus return come from Radix. */
export function Modal({ open, onClose, title, description, children, wide }: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <Radix.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-[100] bg-black/60" />
        <Radix.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={`fixed inset-x-0 bottom-0 z-[101] max-h-[92dvh] overflow-y-auto rounded-t-2xl border border-border bg-card shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}
        >
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <Radix.Title className="font-serif text-xl">{title}</Radix.Title>
              {description && <Radix.Description className="mt-1 text-sm text-muted-foreground">{description}</Radix.Description>}
            </div>
            <Radix.Close aria-label="Close" className="rounded-md p-2 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></Radix.Close>
          </div>
          <div className="px-5 py-5">{children}</div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
