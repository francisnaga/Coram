'use client';

import { FileText, LockKeyhole } from 'lucide-react';

export default function DocumentsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-white">Documents</h1>
        <p className="text-muted-foreground">Matter documents and secure file access.</p>
      </div>
      <div className="glass-panel rounded-2xl border border-white/5 p-8 space-y-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
          <LockKeyhole className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-semibold text-white">Secure document storage is not enabled yet</h2>
        <p className="text-muted-foreground">
          Document uploads and downloads are disabled until private storage, firm and matter access policies,
          file validation, retention rules and recovery procedures have been tested.
        </p>
        <p className="text-sm text-muted-foreground">
          Do not upload confidential client files to this preview.
        </p>
      </div>
    </div>
  );
}
