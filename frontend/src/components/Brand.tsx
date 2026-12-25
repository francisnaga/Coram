export function Mark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 128 128" className={className} aria-hidden="true">
      <rect width="128" height="128" rx="28" fill="#101827" />
      <path d="M87 29H57a29 29 0 0 0 0 70h30" fill="none" stroke="#D8B77A" strokeWidth="9" strokeLinecap="square" />
      <path d="M59 49h31M52 64h38M59 79h31" fill="none" stroke="#F4F1E9" strokeWidth="5" strokeLinecap="round" />
      <path d="M92 29v12M92 87v12" fill="none" stroke="#6D91D8" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <Mark />
      <span className="font-serif text-xl tracking-tight">Coram</span>
    </span>
  );
}
