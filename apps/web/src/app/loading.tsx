export default function AppLoading() {
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 space-y-3">
        <div className="h-5 w-2/5 animate-pulse rounded bg-[var(--bg-elevated)]" />
        <div className="h-4 w-4/5 animate-pulse rounded bg-[var(--bg-elevated)]" />
        <div className="h-4 w-3/5 animate-pulse rounded bg-[var(--bg-elevated)]" />
      </div>
    </main>
  );
}
