import { ArrowDownRight, CalendarDays, CircleAlert, ClipboardList, ListChecks, Plus } from 'lucide-react';
import { Button } from './ui/button';

const metrics = [
  { id: 'schedule', label: 'Today’s diary', icon: CalendarDays, tone: 'bg-primary/10 text-primary' },
  { id: 'overdue', label: 'Overdue tasks', icon: ListChecks, tone: 'bg-destructive/10 text-destructive' },
  { id: 'review', label: 'Unverified dates', icon: CircleAlert, tone: 'bg-warning/10 text-warning' },
  { id: 'queue', label: 'Work queue', icon: ClipboardList, tone: 'bg-success/10 text-success' },
] as const;

export function TodaySummary({ date, counts, onCreate }: {
  date: string;
  counts: Record<typeof metrics[number]['id'], number | undefined>;
  onCreate: () => void;
}) {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Today</h1>
          <p className="mt-1 text-sm text-muted-foreground">{date}</p>
        </div>
        <Button onClick={onCreate}><Plus />New task</Button>
      </header>
      <nav aria-label="Today’s overview" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {metrics.map(({ id, label, icon: Icon, tone }) => (
          <a href={'#' + id} key={id} className="group rounded-lg border bg-card p-3 shadow-xs transition hover:border-primary/50 hover:shadow-md motion-safe:hover:-translate-y-0.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-3xl font-semibold tracking-tight">{counts[id] ?? '—'}</span>
              <span className={'grid size-9 shrink-0 place-items-center rounded-md ' + tone}><Icon className="size-5" /></span>
            </div>
            <div className="mt-3 flex items-center justify-between gap-1 text-sm font-medium text-muted-foreground group-hover:text-foreground">
              {label}<ArrowDownRight className="hidden size-4 shrink-0 lg:block" />
            </div>
          </a>
        ))}
      </nav>
    </>
  );
}
