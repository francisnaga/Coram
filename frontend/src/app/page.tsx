import Link from 'next/link';
import { Brand } from '@/components/Brand';
import { Button } from '@/components/ui/button';

const features = [
  ['Matters', 'One file per matter, with parties, activity and access limited to the people assigned to it.'],
  ['Diary', 'Hearings and filing deadlines keep their source and stay marked unverified until a lawyer confirms them.'],
  ['Work queue and tasks', 'Triage what comes in, assign it, and see what is overdue.'],
];

export default function Home() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5">
      <header className="flex h-16 items-center justify-between">
        <Brand />
        <Button asChild variant="outline"><Link href="/auth">Sign in</Link></Button>
      </header>
      <main className="flex-1 py-16 sm:py-24">
        <h1 className="max-w-3xl font-serif text-4xl leading-tight sm:text-6xl">Run your chambers from one accountable record.</h1>
        <p className="mt-5 max-w-xl text-lg text-muted-foreground">Clients, matters, court dates and office work, with every person seeing only what they should.</p>
        <Button asChild size="lg" className="mt-8"><Link href="/auth">Get started</Link></Button>
        <ul className="mt-20 grid gap-8 border-t border-border pt-8 sm:grid-cols-3">
          {features.map(([title, text]) => (
            <li key={title}>
              <h2 className="font-serif text-xl">{title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>
      </main>
      <footer className="border-t border-border py-6 text-xs text-muted-foreground">Coram · Practice operations for legal chambers</footer>
    </div>
  );
}
