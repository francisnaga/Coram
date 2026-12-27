import { ArrowUpRight, CalendarDays, ListChecks, Mail, Sunrise } from 'lucide-react';
import { Mark } from '@/components/Brand';
import styles from './clerk.module.css';

const prompts = [
  { icon: Sunrise, label: 'Daily briefing', prompt: 'Brief me on today', tone: 'text-primary bg-primary/10' },
  { icon: ListChecks, label: 'Overdue tasks', prompt: 'What is overdue?', tone: 'text-success bg-success/10' },
  { icon: CalendarDays, label: 'Court diary', prompt: 'What is in court this week?', tone: 'text-warning bg-warning/10' },
  { icon: Mail, label: 'Inbox', prompt: 'Check my email for court dates', tone: 'text-primary bg-primary/10' },
];

export function ClerkWelcome({ mail, onAsk }: { mail: boolean; onAsk: (prompt: string) => void }) {
  return (
    <section className={styles.welcome} aria-label="Ask Clerk">
      <div className={styles.seal}><Mark className="size-10 text-primary" /></div>
      <h2 className="mt-7 text-center text-3xl font-semibold tracking-tight sm:text-[2.5rem] sm:leading-tight">
        How can I help <span className="text-primary">today?</span>
      </h2>
      <p className="mx-auto mt-3 max-w-md text-center text-sm leading-relaxed text-muted-foreground sm:text-base">
        Ask about your matters, check court dates or turn a note into tasks for your team.
      </p>
      <div className={mail ? 'mt-8 grid gap-3 sm:grid-cols-2' : 'mt-8 grid gap-3 sm:grid-cols-3'}>
        {prompts.slice(0, mail ? 4 : 3).map(({ icon: Icon, label, prompt, tone }) => (
          <button key={label} type="button" className={styles.prompt} onClick={() => onAsk(prompt)}>
            <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${tone}`}><Icon className="size-5" aria-hidden="true" /></span>
            <span className="flex-1 sm:mt-4">
              <span className="block text-sm font-semibold">{label}</span>
              <span className="mt-0.5 block text-[13px] text-muted-foreground">{prompt}</span>
            </span>
            <ArrowUpRight className="size-4 shrink-0 text-muted-foreground sm:absolute sm:top-5 sm:right-4" aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  );
}
