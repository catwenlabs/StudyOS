"use client";

import type { KnowledgeNodeDto } from "@studyos/protocol";

interface ChildQuestMapProps {
  nodes: KnowledgeNodeDto[];
  selectedNodeId: string | null;
  onSelectNode: (node: KnowledgeNodeDto) => void;
  onStartNode: (node: KnowledgeNodeDto) => void;
}

const ISLAND_EMOJIS = ["🏝️", "🌋", "🌲", "🏰", "🧭", "🔭", "🌈", "🏆", "🚀", "⭐"];

export function ChildQuestMap({
  nodes,
  selectedNodeId,
  onSelectNode,
  onStartNode,
}: ChildQuestMapProps) {
  return (
    <div className="rounded-3xl border-2 border-amber-200 bg-gradient-to-b from-amber-50/80 to-orange-50/60 p-6 dark:border-amber-800/70 dark:from-amber-950/40 dark:to-orange-950/35">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">🗺️ 知识闯关冒险地图</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            点亮每一座小岛，收集星星就能通关啦！
          </p>
        </div>
        <div className="rounded-full bg-[var(--bg-card)] px-3 py-1 text-xs font-semibold text-orange-600 shadow-xs dark:text-orange-400">
          已通关 {nodes.filter((n) => n.status === "MASTERED" || n.status === "SKIPPED").length} /{" "}
          {nodes.length}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {nodes.map((node, index) => {
          const isMastered = node.status === "MASTERED" || node.status === "SKIPPED";
          const isSelected = node.id === selectedNodeId;
          const emoji = ISLAND_EMOJIS[index % ISLAND_EMOJIS.length];

          return (
            <div
              key={node.id}
              onClick={() => onSelectNode(node)}
              className={`cursor-pointer rounded-2xl border-2 p-5 transition hover:-translate-y-0.5 ${
                isMastered
                  ? "border-emerald-300 bg-emerald-50/80 dark:border-emerald-700/70 dark:bg-emerald-950/45"
                  : node.status === "NEEDS_REVIEW"
                    ? "border-amber-400 bg-amber-100/60 dark:border-amber-700/70 dark:bg-amber-950/45"
                    : isSelected
                      ? "border-orange-500 bg-[var(--bg-card)] shadow-md"
                      : "border-orange-200 bg-[var(--bg-card)] dark:border-orange-800/60"
              }`}
            >
              <div className="flex items-start justify-between">
                <span className="text-3xl">{emoji}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    isMastered
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/70 dark:text-emerald-200"
                      : node.status === "IN_PROGRESS"
                        ? "bg-blue-100 text-blue-700 dark:bg-blue-900/70 dark:text-blue-200"
                        : node.status === "NEEDS_REVIEW"
                          ? "bg-amber-200 text-amber-800 dark:bg-amber-900/70 dark:text-amber-200"
                          : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                  }`}
                >
                  {isMastered
                    ? "⭐ 已点亮"
                    : node.status === "IN_PROGRESS"
                      ? "🔥 闯关中"
                      : node.status === "NEEDS_REVIEW"
                        ? "💡 再练一次"
                        : `第 ${index + 1} 关`}
                </span>
              </div>

              <h3 className="mt-3 text-base font-bold text-[var(--text-primary)]">
                {node.title}
              </h3>
              <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                {node.summary}
              </p>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartNode(node);
                }}
                className="mt-4 w-full rounded-xl bg-orange-500 px-3 py-2 text-xs font-bold text-white transition hover:bg-orange-600"
              >
                {isMastered ? "再去复习一下" : "开始这一关 →"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
