import { LockKeyhole, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export default function ChatPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brass">
          Planned module
        </p>
        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Research AI
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Matter-scoped legal research assistance grounded strictly in verified firm records.
        </p>
      </header>

      <div className="space-y-5 rounded-2xl border border-border bg-card p-8 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-brass/30 bg-brass/10 text-brass">
            <Sparkles className="h-5 w-5" />
          </div>
          <Badge variant="outline">Deferred until core gates pass</Badge>
        </div>
        <h2 className="font-serif text-2xl font-semibold text-foreground">
          AI assistance is intentionally deferred
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Coram prioritises reliable client records, matter permissions, verified court dates and
          private storage first. AI-assisted research will only be introduced once source
          boundaries, audit logging and tenant isolation checks are complete.
        </p>
        <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/40 p-4 text-xs leading-5 text-muted-foreground">
          <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-brass" />
          <p>
            Coram will never make legal decisions, calculate statutory limitation periods or send
            client instructions autonomously.
          </p>
        </div>
      </div>
    </div>
  );
}
