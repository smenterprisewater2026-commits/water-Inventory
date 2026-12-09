export default function DashboardLoading() {
  return (
    <div className="space-y-4 sm:space-y-6 animate-pulse" aria-busy="true">
      <div className="flex flex-col gap-2">
        <div className="h-7 w-56 rounded-lg bg-muted" />
        <div className="h-3.5 w-80 max-w-full rounded bg-muted/70" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl border border-border/60 bg-card/60" />
        ))}
      </div>
      <div className="h-72 rounded-2xl border border-border/60 bg-card/60" />
      <div className="h-56 rounded-2xl border border-border/60 bg-card/60" />
    </div>
  );
}
