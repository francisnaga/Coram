import Link from 'next/link';
import { ArrowRight, ArrowUp, CirclePlay, Plus } from 'lucide-react';
import { Brand, Mark } from '@/components/Brand';
import { Button } from '@/components/ui/button';
import Courthouse from './courthouse';
import PracticePreview from './practice-preview';

const questions = [
  ['Can I explore Coram before signing up?', 'Yes. The interactive tour uses fictional records. You can switch views and complete a sample task. Refreshing the page resets the tour.'],
  ['Who can see a matter?', 'Your firm controls access through staff roles and matter assignments. A matter file keeps the parties, references and activity together for the people working on it.'],
  ['How do we check court dates?', 'Keep the source note with the diary entry. Hearing dates and filing deadlines remain marked unverified until a lawyer confirms them.'],
  ['How do I join my chambers?', 'Create an account with the email address your firm invited. Sign in, open Workspaces and invitations, and accept the invitation. If you run the firm, you can create a new workspace.'],
];

export default function Home() {
  return (
    <div id="top">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5 sm:h-20 sm:px-8">
        <Brand />
        <nav aria-label="Homepage" className="hidden items-center gap-9 text-sm font-medium md:flex">
          <a href="#tour" className="hover:underline">Product tour</a>
          <a href="#questions" className="hover:underline">FAQs</a>
        </nav>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost"><Link href="/auth">Sign in</Link></Button>
          <Button asChild className="hidden sm:inline-flex"><Link href="/auth?mode=signup">Get started <ArrowRight /></Link></Button>
        </div>
      </header>
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-4 px-5 pt-12 pb-6 sm:px-8 md:grid-cols-[1fr_1.05fr] md:py-16 lg:py-20">
          <div>
            <p className="mb-6 flex items-center gap-3 text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              <span className="h-0.5 w-8 bg-primary" />Legal practice management
            </p>
            <h1 className="text-[clamp(2.6rem,6vw,4.85rem)] leading-[1.01] font-semibold tracking-[-0.055em]">
              Your day in<br />chambers,<br /><span className="text-primary">in order.</span>
            </h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-muted-foreground">
              From the first hearing to the last filing, keep your matters, court dates and team’s next steps in one place.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild className="h-12 gap-3 px-5 text-base sm:h-12"><Link href="/auth?mode=signup">Get started <ArrowRight /></Link></Button>
              <Button asChild variant="ghost" className="h-12 px-2 sm:h-12"><a href="#tour"><CirclePlay className="size-5" />Take the tour</a></Button>
            </div>
          </div>
          <Courthouse />
        </section>
        <PracticePreview />
        <section id="questions" className="mx-auto grid max-w-6xl gap-8 px-5 py-16 sm:px-8 md:grid-cols-[2fr_3fr] md:py-24">
          <h2 className="text-4xl font-semibold tracking-tight">Common questions</h2>
          <div className="divide-y border-y">
            {questions.map(([question, answer]) => (
              <details key={question} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-5 py-5 text-lg font-medium [&::-webkit-details-marker]:hidden">
                  {question}<Plus className="size-5 shrink-0 text-primary transition-transform group-open:rotate-45" />
                </summary>
                <p className="max-w-prose pb-6 leading-7 text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="bg-muted px-5 py-16 text-center">
          <Mark className="mx-auto mb-5 size-12 text-primary" />
          <h2 className="text-4xl font-semibold tracking-tight">Bring your chambers together.</h2>
          <Button asChild className="mt-7 sm:h-11"><Link href="/auth?mode=signup">Create your account <ArrowRight /></Link></Button>
        </section>
      </main>
      <footer className="mx-auto flex max-w-6xl justify-between px-5 py-7 text-sm text-muted-foreground sm:px-8">
        <span>© {new Date().getFullYear()} Coram</span>
        <a href="#top" className="flex items-center gap-2 hover:underline">Back to top <ArrowUp className="size-4" /></a>
      </footer>
    </div>
  );
}
