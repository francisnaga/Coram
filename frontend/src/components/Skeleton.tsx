/** The shape of a screen while it loads, so nothing jumps and nothing looks broken. */
export function ScreenSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <div className="h-8 w-32 animate-pulse rounded-lg bg-muted" />
      {[0, 1].map((panel) => (
        <div key={panel} className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <div className="h-4 w-24 animate-pulse rounded bg-muted" />
          {[0, 1, 2].map((row) => <div key={row} className="h-12 animate-pulse rounded-lg bg-muted" />)}
        </div>
      ))}
    </div>
  );
}
