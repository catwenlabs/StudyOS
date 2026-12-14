"use client";

import { use, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type {
  ClassroomSessionDto,
  LearnerProfileDto,
  LearningGraphDto,
  TeachingBlock,
} from "@studyos/protocol";
import { api, getActiveProfileId } from "@/lib/api";
import { TeachingBlockRenderer } from "@/components/blocks/TeachingBlockRenderer";

const YouthLearningGraph = dynamic(
  () =>
    import("@/components/graph/YouthLearningGraph").then(
      (mod) => mod.YouthLearningGraph
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] text-xs text-[var(--text-secondary)]">
        正在加载知识图谱...
      </div>
    ),
  }
);

const STAGE_LABEL: Record<string, string> = {
  DIAGNOSE: "摸底了解",
  ANCHOR: "建立直觉",
  MASTER: "深入互动",
  PROVE: "实战检验",
  COMPLETED: "已完成",
};

const STRATEGY_LABEL: Record<string, string> = {
  direct_explain: "分步直讲",
  analogy_story: "兴趣类比/故事",
  socratic_probe: "苏格拉底追问",
  feynman_teachback: "费曼反向教学",
  contrast_boundary: "概念对比辨析",
  counterexample_shock: "反例冲击",
  visual_chart: "图表推导",
  prerequisite_backtrack: "堂内前置补课",
};

export default function ClassroomPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
  const router = useRouter();
  const [profile, setProfile] = useState<LearnerProfileDto | null>(null);
  const [session, setSession] = useState<ClassroomSessionDto | null>(null);
  const [graph, setGraph] = useState<LearningGraphDto | null>(null);
  const [showGraphDrawer, setShowGraphDrawer] = useState(false);
  const [graphFullscreen, setGraphFullscreen] = useState(false);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [goingNext, setGoingNext] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [streamingBlocks, setStreamingBlocks] = useState<TeachingBlock[]>([]);
  const [stageReason, setStageReason] = useState<string | null>(null);
  const [nextNodeId, setNextNodeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  async function loadSession() {
    setError(null);
    setStreamingBlocks([]);
    setStageReason(null);
    setGoingNext(false);
    setRestarting(false);
    setGraphFullscreen(false);
    try {
      const [meRes, sessRes] = await Promise.all([
        api.me(),
        api.getClassroom(sessionId),
      ]);
      const activeId = getActiveProfileId();
      const found =
        meRes.profiles.find((p) => p.id === activeId) ?? meRes.profiles[0] ?? null;
      setProfile(found);
      setSession(sessRes);
      const graphRes = await api.getGraph(sessRes.goalId);
      setGraph(graphRes);

      // Derive next lesson strictly after current node so the last lesson never wraps back to lesson 1
      const currentIdx = graphRes.nodes.findIndex((n) => n.id === sessRes.nodeId);
      const afterCurrent =
        currentIdx >= 0
          ? graphRes.nodes
              .slice(currentIdx + 1)
              .find((n) => n.status !== "MASTERED" && n.status !== "SKIPPED")
          : null;
      setNextNodeId(afterCurrent?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载课堂失败");
    }
  }

  useEffect(() => {
    void loadSession();
  }, [sessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session?.turns.length, streamingBlocks.length]);

  async function submitResponse(payload: {
    message: string;
    questionId?: string;
    selectedChoiceIds?: string[];
  }) {
    if (!session || sending || !payload.message.trim()) return;
    setError(null);
    setSending(true);
    setStreamingBlocks([]);

    // Optimistic append learner turn
    const optimisticLearnerTurn = {
      id: `local_${Date.now()}`,
      turnIndex: session.turns.length + 1,
      role: "LEARNER" as const,
      rawText: payload.message.trim(),
      blocks: [],
      strategyUsed: null,
      dampStage: session.dampStage,
      createdAt: new Date().toISOString(),
    };
    setSession((prev) =>
      prev ? { ...prev, turns: [...prev.turns, optimisticLearnerTurn] } : prev
    );
    setInput("");

    const collectedBlocks: TeachingBlock[] = [];

    try {
      await api.respondClassroomSse(session.id, payload, {
        onStageUpdate: (st) => {
          setStageReason(st.reason);
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  dampStage: st.dampStage as ClassroomSessionDto["dampStage"],
                  activeStrategy:
                    st.activeStrategy as ClassroomSessionDto["activeStrategy"],
                  turnCount: st.turnCount,
                  inBacktrack: st.inBacktrack,
                  backtrackTopic: st.backtrackTopic,
                }
              : prev
          );
        },
        onBlock: (blk) => {
          collectedBlocks.push(blk);
          setStreamingBlocks([...collectedBlocks]);
        },
        onMasteryPreview: (m) => {
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  nodeMasteryScore: m.masteryScore,
                  nodeConfidence: m.confidence,
                  nodeStatus: m.status as ClassroomSessionDto["nodeStatus"],
                }
              : prev
          );
        },
        onSessionCompleted: (done) => {
          setNextNodeId(done.nextRecommendedNodeId);
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  status: "COMPLETED",
                  dampStage: "COMPLETED",
                  summaryMarkdown: done.summaryMarkdown,
                }
              : prev
          );
        },
        onError: (e) => {
          setError(e.message);
        },
        onDone: (d) => {
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  turns: [
                    ...prev.turns,
                    {
                      id: d.turnId,
                      turnIndex: prev.turns.length + 1,
                      role: "TUTOR",
                      rawText: null,
                      blocks: collectedBlocks,
                      strategyUsed: prev.activeStrategy,
                      dampStage: prev.dampStage,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }
              : prev
          );
          setStreamingBlocks([]);
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "发送回复失败");
    } finally {
      setSending(false);
    }
  }

  async function onManualComplete() {
    if (!session || sending) return;
    setSending(true);
    try {
      const res = await api.completeClassroom(session.id);
      setNextNodeId(res.nextRecommendedNodeId);
      setSession((prev) =>
        prev
          ? {
              ...prev,
              status: "COMPLETED",
              dampStage: "COMPLETED",
              summaryMarkdown: res.summaryMarkdown,
              nodeMasteryScore: res.masteryScore,
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "完成本课失败");
    } finally {
      setSending(false);
    }
  }

  async function goNextNode() {
    if (!nextNodeId || goingNext) return;
    setGoingNext(true);
    setError(null);
    try {
      const nextSession = await api.createOrResumeClassroom({
        nodeId: nextNodeId,
        mode: "LEARN",
        forceNew: false,
      });
      router.push(`/classroom/${nextSession.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "进入下一课失败，请重试");
      setGoingNext(false);
    }
  }

  async function restartCurrentLesson() {
    if (!session || restarting) return;
    setRestarting(true);
    setError(null);
    try {
      const freshSession = await api.createOrResumeClassroom({
        nodeId: session.nodeId,
        mode: "LEARN",
        forceNew: true,
      });
      router.push(`/classroom/${freshSession.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "重新开始本课失败");
      setRestarting(false);
    }
  }

  if (!session) {
    return (
      <main className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center text-sm text-[var(--text-secondary)]">
        {error || "正在进入微课堂..."}
      </main>
    );
  }

  const isCompleted = session.status === "COMPLETED";

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      {/* Top Classroom Bar */}
      <header className="sticky top-14 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-card)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href={`/goals/${session.goalId}`}
              className="shrink-0 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              ← 课程
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold sm:text-base">
                {session.nodeTitle}
              </h1>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                {session.goalTitle} · 掌握度 {session.nodeMasteryScore}%
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)]">
              {STAGE_LABEL[session.dampStage] ?? session.dampStage}
            </span>
            <button
              type="button"
              onClick={() => setShowGraphDrawer((v) => !v)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              {showGraphDrawer ? "收起图谱" : "图谱"}
            </button>
            {!isCompleted && (
              <button
                type="button"
                onClick={onManualComplete}
                disabled={sending}
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
              >
                完成本课
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto flex w-full max-w-6xl flex-1 gap-6 px-4 py-6 sm:px-6">
        <div className="flex-1 space-y-5">
          {session.inBacktrack && session.backtrackTopic && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              🔄 堂内前置无缝补课中：我们先花 1–2 轮补齐「{session.backtrackTopic}
              」，补完自动回到「{session.nodeTitle}」。
            </div>
          )}

          {stageReason && (
            <div className="rounded-lg bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)]">
              💡 教学提示：{stageReason}
            </div>
          )}

          {session.turns.map((turn, idx) => {
            const isLatestTutorTurn =
              idx === session.turns.length - 1 && turn.role === "TUTOR";
            if (turn.role === "LEARNER") {
              return (
                <div key={turn.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[var(--accent-solid)] px-4 py-3 text-sm text-white shadow-xs">
                    {turn.rawText}
                  </div>
                </div>
              );
            }

            return (
              <div key={turn.id} className="space-y-3">
                {turn.blocks.map((block) => (
                  <TeachingBlockRenderer
                    key={block.id}
                    block={block}
                    disabled={sending || isCompleted || !isLatestTutorTurn}
                    onQuickAnswer={submitResponse}
                  />
                ))}
              </div>
            );
          })}

          {streamingBlocks.length > 0 && (
            <div className="space-y-3">
              {streamingBlocks.map((block) => (
                <TeachingBlockRenderer
                  key={block.id}
                  block={block}
                  disabled={true}
                />
              ))}
            </div>
          )}

          {sending && streamingBlocks.length === 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--text-secondary)]">
              AI 导师回复中...
            </div>
          )}

          {isCompleted && (
            <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-6 dark:border-emerald-800/70 dark:bg-emerald-950/40">
              <h2 className="text-lg font-bold text-emerald-950 dark:text-emerald-100">
                🎉 微课堂已完成！掌握度 {session.nodeMasteryScore}%
              </h2>
              {session.summaryMarkdown && (
                <div className="mt-3 space-y-2 text-sm leading-relaxed text-emerald-950 dark:text-emerald-100">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h2: ({ children }) => (
                        <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                          {children}
                        </h3>
                      ),
                      h3: ({ children }) => (
                        <h4 className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                          {children}
                        </h4>
                      ),
                      p: ({ children }) => (
                        <p className="leading-relaxed text-emerald-900 dark:text-emerald-200">
                          {children}
                        </p>
                      ),
                      strong: ({ children }) => (
                        <strong className="font-semibold text-emerald-950 dark:text-emerald-100">
                          {children}
                        </strong>
                      ),
                      ul: ({ children }) => (
                        <ul className="list-disc space-y-1 pl-5 text-emerald-900 dark:text-emerald-200">
                          {children}
                        </ul>
                      ),
                      ol: ({ children }) => (
                        <ol className="list-decimal space-y-1 pl-5 text-emerald-900 dark:text-emerald-200">
                          {children}
                        </ol>
                      ),
                    }}
                  >
                    {session.summaryMarkdown}
                  </ReactMarkdown>
                </div>
              )}
              <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">
                系统已自动触发「课后习性蒸馏」，下次开课会更懂你的学习节奏。
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {nextNodeId && (
                  <button
                    type="button"
                    onClick={goNextNode}
                    disabled={goingNext || restarting}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {goingNext ? "正在备课进入下一课..." : "进入下一课 →"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={restartCurrentLesson}
                  disabled={goingNext || restarting}
                  className="rounded-xl border border-emerald-300 bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-700/70 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                >
                  {restarting ? "正在重新备课..." : "重新学一遍"}
                </button>
                <Link
                  href={`/goals/${session.goalId}`}
                  className="rounded-xl border border-emerald-300 bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-700/70 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                >
                  返回课程主页
                </Link>
                <Link
                  href="/habits"
                  className="rounded-xl border border-emerald-300 bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-700/70 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                >
                  查看 AI 习性画像
                </Link>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-600 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Collapsible Mini Graph Sidebar (Desktop) + Bottom Sheet (Mobile) */}
        {showGraphDrawer && graph && (
          <>
            <aside className="hidden w-96 shrink-0 lg:block">
              <div className="sticky top-32 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-xs">
                <p className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                  当前课程总览图谱
                </p>
                <YouthLearningGraph
                  nodes={graph.nodes}
                  edges={graph.edges}
                  selectedNodeId={session.nodeId}
                  compact
                  fullscreen={false}
                  onFullscreenChange={(next) => {
                    if (next) setGraphFullscreen(true);
                  }}
                  onSelectNode={(n) => {
                    if (n.id !== session.nodeId) {
                      router.push(`/goals/${session.goalId}`);
                    }
                  }}
                />
              </div>
            </aside>

            <div className="fixed inset-0 z-40 flex items-end bg-slate-900/40 backdrop-blur-xs dark:bg-black/65 lg:hidden">
              <div className="w-full rounded-t-3xl border-t border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    当前课程总览图谱
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowGraphDrawer(false)}
                    className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]"
                  >
                    关闭
                  </button>
                </div>
                <YouthLearningGraph
                  nodes={graph.nodes}
                  edges={graph.edges}
                  selectedNodeId={session.nodeId}
                  compact
                  fullscreen={false}
                  onFullscreenChange={(next) => {
                    if (next) {
                      setShowGraphDrawer(false);
                      setGraphFullscreen(true);
                    }
                  }}
                  onSelectNode={(n) => {
                    setShowGraphDrawer(false);
                    if (n.id !== session.nodeId) {
                      router.push(`/goals/${session.goalId}`);
                    }
                  }}
                />
              </div>
            </div>
          </>
        )}

        {graphFullscreen && graph && (
          <div className="fixed inset-0 z-50">
            <YouthLearningGraph
              nodes={graph.nodes}
              edges={graph.edges}
              selectedNodeId={session.nodeId}
              compact
              fullscreen
              onFullscreenChange={setGraphFullscreen}
              onSelectNode={(n) => {
                setGraphFullscreen(false);
                if (n.id !== session.nodeId) {
                  router.push(`/goals/${session.goalId}`);
                }
              }}
            />
          </div>
        )}
      </div>

      {/* Bottom Composer */}
      {!isCompleted && (
        <footer className="sticky bottom-0 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-3">
          <div className="mx-auto max-w-6xl space-y-2">
            <div className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
              <button
                type="button"
                disabled={sending}
                onClick={() => submitResponse({ message: "我理解了，请继续下一步或给我一个检验题。" })}
                className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
              >
                继续下一步
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => submitResponse({ message: "这里还不太懂，请换一个更直观的例子讲一遍。" })}
                className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
              >
                没太懂，换种讲法
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => submitResponse({ message: "请出一道实战小测验考考我，检验我是不是真懂了。" })}
                className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
              >
                出题考考我
              </button>
              {session.nodeMasteryScore >= 80 && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={onManualComplete}
                  className="shrink-0 rounded-full border border-emerald-300 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60 sm:ml-auto"
                >
                  ✓ 已掌握 {session.nodeMasteryScore}% · 完成本课
                </button>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitResponse({ message: input });
              }}
              className="flex gap-2 sm:gap-3"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
                placeholder="输入你的回答、推导过程或追问..."
                className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)] sm:px-4 sm:py-3"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="shrink-0 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-40 sm:px-6 sm:py-3"
              >
                发送
              </button>
            </form>
          </div>
        </footer>
      )}
    </div>
  );
}
