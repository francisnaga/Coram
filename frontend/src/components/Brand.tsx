export function Mark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M50 8C24.6 8 10 22.8 10 49v39a4 4 0 0 0 4 4h72a4 4 0 0 0 4-4V49C90 22.8 75.4 8 50 8Zm8.5 31.5a11.5 11.5 0 0 0-11.5 11.5V92H70V51a11.5 11.5 0 0 0-11.5-11.5Z" />
      <rect x="53" y="61" width="11" height="31" rx="2" />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <Mark className="size-8 text-primary" />
      <span className="font-serif text-xl font-semibold tracking-tight">Coram</span>
    </span>
  );
}
