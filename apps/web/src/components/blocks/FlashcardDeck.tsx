import { useState } from "react";
import type { FlashcardDto } from "@studyos/protocol";

const DIFFICULTY_META: Record<
  FlashcardDto["difficulty"],
  { label: string; className: string }
> = {
  hard: {
    label: "高难重点",
    className:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-300",
  },
  medium: {
    label: "核心巩固",
    className:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300",
  },
  easy: {
    label: "基础回顾",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300",
  },
};

export function FlashcardDeck({ cards }: { cards: FlashcardDto[] }) {
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});

  if (cards.length === 0) return null;

  function toggleCard(id: string) {
    setFlippedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            🃏 本节记忆卡片
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            难题置顶 · 点击翻转自测，将在 1 / 3 / 7 天复习中重考
          </p>
        </div>
        <span className="rounded-full bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
          共 {cards.length} 张
        </span>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        {cards.map((card, idx) => {
          const isFlipped = Boolean(flippedIds[card.id]);
          const diff = DIFFICULTY_META[card.difficulty] ?? DIFFICULTY_META.medium;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => toggleCard(card.id)}
              className={`group flex min-h-[108px] flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                isFlipped
                  ? "border-emerald-300 bg-emerald-50/80 dark:border-emerald-700/80 dark:bg-emerald-950/50"
                  : "border-[var(--border-subtle)] bg-[var(--bg-page)] hover:border-[var(--accent)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  #{idx + 1} · {isFlipped ? "参考要点" : "自测提问"}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${diff.className}`}
                >
                  {diff.label}
                </span>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-[var(--text-primary)]">
                {isFlipped ? card.back : card.front}
              </p>

              <p className="mt-2 text-[11px] text-[var(--text-muted)] group-hover:text-[var(--accent)]">
                {isFlipped ? "点击翻回提问 ↺" : "先在脑中回忆，再点击查看要点 →"}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
