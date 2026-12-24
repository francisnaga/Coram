import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CoramLogo } from '@/components/brand/CoramLogo';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-16 text-center">
      <CoramLogo className="mb-10" />
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-brass">
        404 · Page not found
      </p>
      <h1 className="mt-3 font-serif text-4xl font-semibold tracking-tight text-foreground">
        This page isn&apos;t in the register
      </h1>
      <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
        The link may be outdated or the record may have moved. Return to the overview to continue working.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button asChild>
          <Link href="/dashboard">
            <ArrowLeft className="h-4 w-4" /> Open workspace
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/">Return home</Link>
        </Button>
      </div>
    </main>
  );
}
