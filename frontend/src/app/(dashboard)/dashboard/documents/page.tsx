import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export default function DocumentsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brass">
          Planned module
        </p>
        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Documents
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Private matter document storage and controlled downloads.
        </p>
      </header>

      <div className="space-y-5 rounded-2xl border border-border bg-card p-8 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-600/25 bg-amber-500/10 text-amber-700 dark:text-amber-300">
            <LockKeyhole className="h-5 w-5" />
          </div>
          <Badge variant="warning">Deliberately disabled</Badge>
        </div>
        <h2 className="font-serif text-2xl font-semibold text-foreground">
          Secure document storage is not switched on yet
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Document uploads and downloads remain locked until private durable object storage,
          matter-level download permissions, file validation, retention policies and backup recovery
          drills are verified end to end.
        </p>
        <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/40 p-4 text-xs leading-5 text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brass" />
          <p>
            Please do not upload privileged or confidential client files until this module is
            formally enabled for your firm.
          </p>
        </div>
      </div>
    </div>
  );
}
