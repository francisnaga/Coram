'use client';

import { LockKeyhole } from 'lucide-react';

export default function ChatPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-white">Legal AI</h1>
        <p className="text-muted-foreground">Matter-aware legal research assistance.</p>
      </div>
      <div className="glass-panel rounded-2xl border border-white/5 p-8 space-y-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
          <LockKeyhole className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-semibold text-white">AI assistance is not enabled yet</h2>
        <p className="text-muted-foreground">
          AI features will be introduced after matter permissions, document access controls,
          audit logging and legal-source boundaries are validated.
        </p>
        <p className="text-sm text-muted-foreground">
          The system will not make legal decisions, calculate statutory deadlines or send instructions autonomously.
        </p>
      </div>
    </div>
  );
}
