'use client';

import { useState, type FormEvent } from 'react';
import { Button } from './button';
import { Modal } from './dialog';
import { Input } from './input';
import { Textarea } from './textarea';
import { getErrorMessage, needsConfirmation } from '@/lib/errors';
import { cn } from '@/lib/utils';

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {description && <p className="sr-only">{description}</p>}
      </div>
      {action}
    </header>
  );
}

const tones = {
  neutral: 'border-border bg-muted text-muted-foreground',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  danger: 'border-destructive/25 bg-destructive/10 text-destructive',
  success: 'border-success/25 bg-success/10 text-success',
};
export type Tone = keyof typeof tones;

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>;
}

export function Panel({ title, action, children, className }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('overflow-hidden rounded-lg border border-border bg-card shadow-xs', className)}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Spinner() {
  return <span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent" />;
}

export function Loading() {
  return (
    <div className="space-y-3 p-4" role="status" aria-label="Loading">
      {[0, 1, 2].map((item) => <div key={item} className="h-14 animate-pulse rounded-md bg-muted" />)}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="px-6 py-10 text-center">
      <p className="text-sm font-semibold">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

export function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert" className="px-6 py-10 text-center">
      <p className="text-sm font-semibold">Could not load this</p>
      <p className="mt-1 text-sm text-muted-foreground">{getErrorMessage(error)}</p>
      <Button variant="outline" className="mt-4" onClick={retry}>Try again</Button>
    </div>
  );
}

export function Select({ className, ...props }: React.ComponentProps<'select'>) {
  return <select className={cn('h-11 sm:h-9 w-full min-w-0 rounded-md border border-input bg-card shadow-xs disabled:opacity-50 aria-invalid:border-destructive px-3 text-base md:text-sm', className)} {...props} />;
}

export type Option = { value: string; label: string };
export const toOptions = (labels: Record<string, string>): Option[] => Object.entries(labels).map(([value, label]) => ({ value, label }));

export type Field = {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'textarea' | 'select' | 'date' | 'time' | 'datetime-local' | 'checkbox';
  options?: Option[];
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  placeholder?: string;
  hint?: string;
  show?: (values: FormValues) => boolean;
  /** Rarely needed: kept under "More details". */
  more?: boolean;
};
export type FormValues = Record<string, string>;

type FormDialogProps = {
  title: string;
  description?: string;
  fields: Field[];
  initial: FormValues;
  submitLabel: string;
  /** Other things that can be done with this record, under the form. */
  actions?: { label: string; run: (values: FormValues) => void }[];
  /** `confirmed` is true when the user submits again after a warning. */
  onSubmit: (values: FormValues, confirmed: boolean) => Promise<unknown>;
  onClose: () => void;
};

/** Mount only while open, so every opening starts from `initial`. */
export function FormDialog({ title, description, fields, initial, submitLabel, actions, onSubmit, onClose }: FormDialogProps) {
  const [values, setValues] = useState<FormValues>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [warned, setWarned] = useState(false);
  // Open already when one of the tucked-away fields has something in it.
  const [all, setAll] = useState(() => fields.some((field) => field.more && field.type !== 'select' && initial[field.name]));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onSubmit(Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()])), warned);
      onClose();
    } catch (failure) {
      setError(getErrorMessage(failure));
      setWarned(needsConfirmation(failure));
      setBusy(false);
    }
  };

  return (
    <Modal open wide={fields.length > 4} onClose={onClose} title={title} description={description}>
      <form onSubmit={submit} className="space-y-4">
        {fields.filter((field) => (!field.show || field.show(values)) && (all || !field.more)).map((field) => {
          const id = `field-${field.name}`;
          const common = {
            id,
            required: field.required,
            value: values[field.name] ?? '',
            onChange: (event: { target: { value: string } }) => setValues((current) => ({ ...current, [field.name]: event.target.value })),
          };
          if (field.type === 'checkbox') {
            return (
              <label key={field.name} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4" checked={values[field.name] === 'yes'}
                  onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.checked ? 'yes' : '' }))} />
                {field.label}
              </label>
            );
          }
          return (
            <div key={field.name} className="space-y-1.5">
              <label htmlFor={id} className="text-sm font-medium">
                {field.label}
                {!field.required && <span className="font-normal text-muted-foreground"> (optional)</span>}
              </label>
              {field.type === 'textarea' ? (
                <Textarea {...common} rows={3} minLength={field.minLength} maxLength={field.maxLength} placeholder={field.placeholder} />
              ) : field.type === 'select' ? (
                <Select {...common}>
                  {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </Select>
              ) : (
                <Input {...common} type={field.type ?? 'text'} minLength={field.minLength} maxLength={field.maxLength} placeholder={field.placeholder} />
              )}
              {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
            </div>
          );
        })}
        {!all && fields.some((field) => field.more) && (
          <button type="button" onClick={() => setAll(true)} className="text-sm font-medium text-primary">More details</button>
        )}
        {error && <p role="alert" className="rounded-lg border border-destructive/50 px-3 py-2 text-sm text-destructive">{error}</p>}
        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy && <Spinner />}{warned ? 'Save anyway' : submitLabel}</Button>
          {actions?.map((action) => <Button key={action.label} type="button" variant="ghost" className="sm:mr-auto sm:order-first" onClick={() => action.run(values)} disabled={busy}>{action.label}</Button>)}
        </div>
      </form>
    </Modal>
  );
}

export type Confirmation = { title: string; body: string; label: string; run: () => Promise<unknown> };

export function ConfirmDialog({ confirmation, onClose }: { confirmation: Confirmation | null; onClose: () => void }) {
  if (!confirmation) return null;
  return (
    <FormDialog title={confirmation.title} description={confirmation.body} fields={[]} initial={{}}
      submitLabel={confirmation.label} onSubmit={confirmation.run} onClose={onClose} />
  );
}

export function LoadMore({ hasNextPage, isFetchingNextPage, fetchNextPage, shown, total }: {
  hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown; shown: number; total: number;
}) {
  if (!hasNextPage) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
      <span>Showing {shown} of {total}</span>
      <Button variant="outline" size="sm" onClick={() => void fetchNextPage()} disabled={isFetchingNextPage}>
        {isFetchingNextPage ? 'Loading…' : 'Show more'}
      </Button>
    </div>
  );
}
