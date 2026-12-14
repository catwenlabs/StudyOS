export default function GoalLoading() {
  return (
    <div className="min-h-[calc(100vh-3.5rem)]">
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-card)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="h-6 w-52 animate-pulse rounded bg-[var(--bg-elevated)]" />
          <div className="h-6 w-28 animate-pulse rounded bg-[var(--bg-elevated)]" />
        </div>
      </div>
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-6">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 space-y-3">
          <div className="h-4 w-28 animate-pulse rounded bg-[var(--bg-elevated)]" />
          <div className="h-6 w-64 animate-pulse rounded bg-[var(--bg-elevated)]" />
          <div className="h-4 w-full max-w-xl animate-pulse rounded bg-[var(--bg-elevated)]" />
        </div>
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]"
            />
          ))}
        </div>
      </main>
    </div>
  );
}
