import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="font-serif text-2xl">Page not found</h1>
      <Button asChild className="mt-5"><Link href="/dashboard">Go to your overview</Link></Button>
    </main>
  );
}
