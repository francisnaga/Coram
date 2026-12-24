import Link from 'next/link';
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarCheck2,
  ClipboardCheck,
  Database,
  LockKeyhole,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CoramLogo, CoramMark } from '@/components/brand/CoramLogo';
import { Badge } from '@/components/ui/badge';

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {/* Top navigation */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="focus:outline-none">
            <CoramLogo markClassName="h-6 w-6" />
          </Link>
          <nav className="hidden items-center gap-7 text-sm text-muted-foreground md:flex">
            <Link href="#workflows" className="transition-colors hover:text-foreground">
              Workflows
            </Link>
            <Link href="#security" className="transition-colors hover:text-foreground">
              Access control
            </Link>
            <Link href="#principles" className="transition-colors hover:text-foreground">
              Principles
            </Link>
          </nav>
          <div className="flex items-center gap-3">
            <Link
              href="/auth"
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Sign in
            </Link>
            <Button size="sm" asChild>
              <Link href="/auth">
                Open workspace <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-5 pt-16 pb-20 sm:px-8 sm:pt-24 sm:pb-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brass">
              Practice operating system
            </p>
            <h1 className="mt-5 font-serif text-5xl leading-[1.08] font-semibold tracking-[-0.025em] text-foreground sm:text-6xl lg:text-[68px]">
              Order for every matter in chambers.
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
              Coram keeps client records, matters, incoming work, tasks and court dates in one
              accountable register — with firm-level access enforced at the database boundary.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" className="h-11 px-6" asChild>
                <Link href="/auth">
                  Launch Coram <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" className="h-11 px-6" asChild>
                <Link href="#workflows">See how it works</Link>
              </Button>
            </div>
            <p className="mt-5 text-xs text-muted-foreground">
              Built for real legal offices. Clear records before automation.
            </p>
          </div>

          {/* Architectural workspace preview */}
          <div className="mt-16 overflow-hidden rounded-2xl border border-border bg-card shadow-[0_20px_60px_-24px_rgba(11,17,26,0.18)] dark:shadow-[0_24px_60px_-24px_rgba(0,0,0,0.65)]">
            <div className="flex items-center justify-between border-b border-border bg-muted/40 px-5 py-3">
              <div className="flex items-center gap-2.5">
                <CoramMark className="h-4 w-4 text-foreground" />
                <span className="font-serif text-sm font-semibold text-foreground">Coram</span>
                <span className="text-muted-foreground/50">/</span>
                <span className="text-xs text-muted-foreground">Chambers Overview</span>
              </div>
              <span className="font-mono text-[11px] text-muted-foreground">
                WAT · Africa/Lagos
              </span>
            </div>

            <div className="grid divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              {/* Left mock panel — Matter Register */}
              <div className="p-6 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Active Matter Register
                  </h2>
                  <span className="text-xs text-muted-foreground tabular-nums">3 shown</span>
                </div>
                <div className="mt-4 divide-y divide-border rounded-xl border border-border">
                  {[
                    {
                      ref: 'MAT-2026-00014',
                      title: 'Okonkwo & Sons v. Meridian Haulage Ltd',
                      area: 'Litigation',
                      status: 'Open',
                      variant: 'success' as const,
                    },
                    {
                      ref: 'MAT-2026-00019',
                      title: 'Transfer of Title — Plot 42 Independence Layout',
                      area: 'Property & Land',
                      status: 'On hold',
                      variant: 'warning' as const,
                    },
                    {
                      ref: 'MAT-2026-00022',
                      title: 'Estate of Late Chief A. N. Eze',
                      area: 'Probate & Estate',
                      status: 'Open',
                      variant: 'success' as const,
                    },
                  ].map((item) => (
                    <div
                      key={item.ref}
                      className="flex flex-col justify-between gap-2 px-4 py-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-medium text-brass tabular-nums">
                          {item.ref}
                        </p>
                        <p className="mt-0.5 truncate text-sm font-medium text-foreground">
                          {item.title}
                        </p>
                        <p className="text-xs text-muted-foreground">{item.area}</p>
                      </div>
                      <Badge variant={item.variant} className="w-fit shrink-0">
                        {item.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right mock panel — Verified Court Diary */}
              <div className="bg-muted/20 p-6 lg:col-span-5">
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Court Diary Verification
                </h2>
                <div className="mt-4 space-y-3">
                  <div className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Court hearing
                      </span>
                      <Badge variant="success">Verified</Badge>
                    </div>
                    <p className="mt-2 text-sm font-medium text-foreground">
                      Motion on Notice — High Court No. 3
                    </p>
                    <p className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">
                      Tue 12 Jan · 09:00 WAT
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Checked against signed hearing notice from registry.
                    </p>
                  </div>

                  <div className="rounded-xl border border-amber-600/25 bg-amber-500/5 p-4 dark:border-amber-400/25">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                        Filing deadline
                      </span>
                      <Badge variant="warning">Unverified</Badge>
                    </div>
                    <p className="mt-2 text-sm font-medium text-foreground">
                      Written Address in Reply
                    </p>
                    <p className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">
                      Fri 15 Jan · 15:00 WAT
                    </p>
                    <p className="mt-2 text-xs text-amber-800/90 dark:text-amber-300/90">
                      Awaiting lawyer confirmation before reliance.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core workflows */}
        <section id="workflows" className="border-t border-border bg-card py-20 sm:py-24">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brass">
                Core workflows
              </p>
              <h2 className="mt-3 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                Built around how chambers actually run.
              </h2>
              <p className="mt-3 text-base leading-7 text-muted-foreground">
                Every incoming instruction, deadline and follow-up lands in a structured record so
                work is visible, assigned and traceable.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
              {[
                {
                  icon: BriefcaseBusiness,
                  title: 'Matter Register',
                  desc: 'Sequential matter references assigned atomically by PostgreSQL, linked parties, staff access lists and append-only activity history.',
                },
                {
                  icon: ClipboardCheck,
                  title: 'Work Queue & Tasks',
                  desc: 'Capture court notices, emails and client instructions as they arrive. Triage them to a matter and convert them into owned tasks with due dates.',
                },
                {
                  icon: CalendarCheck2,
                  title: 'Verified Court Diary',
                  desc: 'Hearings and filing deadlines require source notes and remain explicitly unverified until a principal or lawyer confirms them.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-border bg-background p-7 transition-colors hover:border-brass/35"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card text-foreground">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-5 font-serif text-xl font-semibold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-6 text-muted-foreground">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Security & honest status */}
        <section id="security" className="border-t border-border py-20 sm:py-24">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-8 lg:grid-cols-2 lg:items-start">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brass">
                Security by design
              </p>
              <h2 className="mt-3 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                Permissions live in the database, not just the UI.
              </h2>
              <p className="mt-4 text-base leading-7 text-muted-foreground">
                Coram enforces tenant isolation and matter-level access using PostgreSQL Row-Level
                Security on every query. The API runs exclusively with the signed-in user&apos;s
                JWT — never a service-role bypass key.
              </p>
              <div className="mt-8 space-y-4">
                {[
                  {
                    icon: Database,
                    title: 'Isolated tenant schema',
                    desc: 'All practice tables, triggers and RPCs stay isolated with zero anonymous access.',
                  },
                  {
                    icon: ShieldCheck,
                    title: 'Role-aware matter access',
                    desc: 'Firm membership alone does not expose restricted matters. Staff see only what they are assigned to.',
                  },
                  {
                    icon: LockKeyhole,
                    title: 'Deliberately staged modules',
                    desc: 'Document uploads and AI assistance remain disabled until private object storage, retention and audit checks are complete.',
                  },
                ].map((point) => (
                  <div key={point.title} className="flex gap-3.5">
                    <point.icon className="mt-0.5 h-5 w-5 shrink-0 text-brass" />
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">{point.title}</h3>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">{point.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div
              id="principles"
              className="rounded-2xl border border-border bg-card p-8 shadow-xs"
            >
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Operating principles
              </p>
              <ol className="mt-6 space-y-6">
                {[
                  ['01', 'Matter-centred', 'Every notice, task and hearing belongs to a traceable legal record.'],
                  ['02', 'Accountable', 'Ownership, status changes and court date verifications leave an immutable history.'],
                  ['03', 'Honest about legal risk', 'Coram is practice-management software, not legal advice. Lawyers retain judgment over filings and deadlines.'],
                ].map(([num, title, desc]) => (
                  <li key={num} className="flex gap-4">
                    <span className="font-mono text-xs font-semibold text-brass tabular-nums pt-0.5">
                      {num}
                    </span>
                    <div>
                      <p className="font-serif text-lg font-semibold text-foreground">{title}</p>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">{desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-8 border-t border-border pt-6">
                <Button className="w-full" asChild>
                  <Link href="/auth">
                    Sign in to your chambers <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-card py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 text-center sm:flex-row sm:px-8 sm:text-left">
          <CoramLogo markClassName="h-5 w-5" />
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} Coram. Practice-management software — not a source of legal advice.
          </p>
        </div>
      </footer>
    </div>
  );
}
