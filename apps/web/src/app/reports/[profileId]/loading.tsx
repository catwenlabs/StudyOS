export default function ReportLoading() {
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
      <div className="h-36 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]" />
      <div className="h-48 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]" />
    </main>
  );
}
