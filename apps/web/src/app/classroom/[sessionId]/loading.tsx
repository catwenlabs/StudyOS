export default function ClassroomLoading() {
  return (
    <div className="min-h-[calc(100vh-3.5rem)]">
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-card)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="h-6 w-48 animate-pulse rounded bg-[var(--bg-elevated)]" />
          <div className="h-6 w-24 animate-pulse rounded bg-[var(--bg-elevated)]" />
        </div>
      </div>
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 space-y-3">
          <div className="h-5 w-1/3 animate-pulse rounded bg-[var(--bg-elevated)]" />
          <div className="h-4 w-full animate-pulse rounded bg-[var(--bg-elevated)]" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-[var(--bg-elevated)]" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-[var(--bg-elevated)]" />
        </div>
      </main>
    </div>
  );
}
