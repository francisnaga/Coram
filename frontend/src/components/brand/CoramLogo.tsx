import { cn } from '@/lib/utils';

interface CoramMarkProps {
  className?: string;
}

/**
 * Coram monochrome keyway arch brand mark.
 * Uses `currentColor` so it adapts cleanly across light and dark surfaces.
 */
export function CoramMark({ className }: CoramMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      fill="none"
      role="img"
      aria-label="Coram"
      className={cn('h-7 w-7 shrink-0', className)}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M50 8C24.6 8 10 22.8 10 49v39a4 4 0 0 0 4 4h72a4 4 0 0 0 4-4V49C90 22.8 75.4 8 50 8Zm8.5 31.5a11.5 11.5 0 0 0-11.5 11.5V92H70V51a11.5 11.5 0 0 0-11.5-11.5Z"
        fill="currentColor"
      />
      <rect x="53" y="61" width="11" height="31" rx="2" fill="currentColor" />
    </svg>
  );
}

interface CoramLogoProps {
  className?: string;
  markClassName?: string;
  showSubtitle?: boolean;
  subtitle?: string;
}

export function CoramLogo({
  className,
  markClassName,
  showSubtitle = false,
  subtitle = 'PRACTICE OPERATING SYSTEM',
}: CoramLogoProps) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 text-foreground', className)}>
      <CoramMark className={markClassName} />
      <div className="flex flex-col leading-none">
        <span className="font-serif text-[22px] font-semibold tracking-[-0.025em] text-foreground">
          Coram
        </span>
        {showSubtitle && (
          <span className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
