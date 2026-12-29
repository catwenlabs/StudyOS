import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ClassroomSessionDto, TeachingBlock } from "@studyos/protocol";
import { api } from "@/lib/api";
import {
  classroomQueryOptions,
  graphQueryOptions,
  queryKeys,
} from "@/lib/queryClient";
import { TeachingBlockRenderer } from "@/components/blocks/TeachingBlockRenderer";
import {
  DiscussionComposer,
  PostClassDiscussionPanel,
} from "@/components/blocks/PostClassDiscussionPanel";
import { FlashcardDeck } from "@/components/blocks/FlashcardDeck";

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

const REMARK_PLUGINS = [remarkGfm];

interface ComposerProps {
  sending: boolean;
  masteryScore: number;
  onSubmit: (payload: { message: string }) => void;
  onManualComplete: () => void;
}

/**
 * Isolated composer component so keystrokes NEVER trigger re-renders of the
 * conversation history, Markdown blocks, or KaTeX formulas.
 */
const ClassroomComposer = memo(function ClassroomComposer({
  sending,
  masteryScore,
  onSubmit,
  onManualComplete,
}: ComposerProps) {
  const [input, setInput] = useState("");

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput("");
    onSubmit({ message: trimmed });
  }

  return (
    <footer className="sticky bottom-0 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-3">
      <div className="mx-auto max-w-6xl space-y-2">
        <div className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              onSubmit({ message: "我理解了，请继续下一步或给我一个检验题。" })
            }
            className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
          >
            继续下一步
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              onSubmit({ message: "这里还不太懂，请换一个更直观的例子讲一遍。" })
            }
            className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
          >
            没太懂，换种讲法
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              onSubmit({
                message: "这里比较抽象，请用分步交互动画直观演示一下它的运作过程。",
              })
            }
            className="shrink-0 rounded-full border border-sky-200 bg-sky-50/70 px-3 py-1 text-xs font-medium text-sky-700 hover:border-sky-400 hover:bg-sky-100/70 disabled:opacity-40 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/50"
          >
            🎬 动画演示一下
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              onSubmit({
                message: "请出一道实战小测验考考我，检验我是不是真懂了。",
              })
            }
            className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
          >
            出题考考我
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              onSubmit({
                message:
                  "我想用费曼学习法，用自己的话讲给你听，请你扮演好奇的初学者听我讲并追问漏洞。",
              })
            }
            className="shrink-0 rounded-full border border-indigo-200 bg-indigo-50/70 px-3 py-1 text-xs font-medium text-indigo-700 hover:border-indigo-400 hover:bg-indigo-100/70 disabled:opacity-40 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-900/50"
          >
            🗣️ 我来讲给你听（费曼）
          </button>
          {masteryScore >= 80 && (
            <button
              type="button"
              disabled={sending}
              onClick={onManualComplete}
              className="shrink-0 rounded-full border border-emerald-300 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60 sm:ml-auto"
            >
              ✓ 已掌握 {masteryScore}% · 完成本课
            </button>
          )}
        </div>

        <form onSubmit={handleFormSubmit} className="flex gap-2 sm:gap-3">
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
  );
});

export function ClassroomPage() {
  const { sessionId } = useParams({ from: "/classroom/$sessionId" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const sessionQuery = useQuery(classroomQueryOptions(sessionId));
  const session = sessionQuery.data ?? null;

  // Non-blocking background query solely to determine the next recommended lesson
  const graphQuery = useQuery({
    ...graphQueryOptions(session?.goalId ?? ""),
    enabled: Boolean(session?.goalId),
  });

  const [sending, setSending] = useState(false);
  const [goingNext, setGoingNext] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [expandingCurrent, setExpandingCurrent] = useState(false);
  const [startingSubNodeId, setStartingSubNodeId] = useState<string | null>(null);
  const [streamingBlocks, setStreamingBlocks] = useState<TeachingBlock[]>([]);
  const [stageReason, setStageReason] = useState<string | null>(null);
  const [completedNextNodeId, setCompletedNextNodeId] = useState<string | null | undefined>(
    undefined
  );
  const [peekingNotes, setPeekingNotes] = useState(false);
  const [usedPeekThisTurn, setUsedPeekThisTurn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discussionStreaming, setDiscussionStreaming] = useState(false);
  const [discussionStreamingReply, setDiscussionStreamingReply] = useState("");
  const [discussionClearing, setDiscussionClearing] = useState(false);
  const [discussionError, setDiscussionError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setError(null);
    setStreamingBlocks([]);
    setStageReason(null);
    setGoingNext(false);
    setRestarting(false);
    setExpandingCurrent(false);
    setStartingSubNodeId(null);
    setCompletedNextNodeId(undefined);
    setPeekingNotes(false);
    setUsedPeekThisTurn(false);
  }, [sessionId]);

  const currentNodeChildren = useMemo(() => {
    if (!session || !graphQuery.data) return [];
    return graphQuery.data.nodes.filter((n) => n.parentNodeId === session.nodeId);
  }, [session, graphQuery.data]);

  const canExpandCurrentNode = useMemo(() => {
    if (!session || !graphQuery.data) return false;
    if (currentNodeChildren.length > 0) return false;
    if (graphQuery.data.nodes.length >= 60) return false;
    const nodeMap = new Map(graphQuery.data.nodes.map((n) => [n.id, n]));
    const current = nodeMap.get(session.nodeId);
    if (!current) return false;
    let depth = 0;
    let cursor = current.parentNodeId;
    while (cursor && depth < 10) {
      depth += 1;
      cursor = nodeMap.get(cursor)?.parentNodeId ?? null;
    }
    return depth < 2;
  }, [session, graphQuery.data, currentNodeChildren.length]);

  async function onExpandCurrentNode() {
    if (!session || expandingCurrent) return;
    setExpandingCurrent(true);
    setError(null);
    try {
      const updated = await api.expandNode(session.goalId, session.nodeId);
      queryClient.setQueryData(queryKeys.graph(session.goalId), updated);
      void queryClient.invalidateQueries({ queryKey: queryKeys.goals });
    } catch (err) {
      setError(err instanceof Error ? err.message : "深入拆解本节失败");
    } finally {
      setExpandingCurrent(false);
    }
  }

  async function enterSubNodeLesson(nodeId: string) {
    if (startingSubNodeId) return;
    setStartingSubNodeId(nodeId);
    setError(null);
    try {
      const subSession = await api.createOrResumeClassroom({
        nodeId,
        mode: "LEARN",
        forceNew: false,
      });
      queryClient.setQueryData(queryKeys.classroom(subSession.id), subSession);
      void queryClient.invalidateQueries({ queryKey: queryKeys.activeSessions });
      await navigate({
        to: "/classroom/$sessionId",
        params: { sessionId: subSession.id },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "进入细分章节失败");
      setStartingSubNodeId(null);
    }
  }

  const derivedNextNodeId = useMemo(() => {
    if (completedNextNodeId !== undefined) return completedNextNodeId;
    if (!session || !graphQuery.data) return null;
    const nodes = graphQuery.data.nodes;
    const currentIdx = nodes.findIndex((n) => n.id === session.nodeId);
    if (currentIdx < 0) return null;
    const afterCurrent = nodes
      .slice(currentIdx + 1)
      .find((n) => n.status !== "MASTERED" && n.status !== "SKIPPED");
    return afterCurrent?.id ?? null;
  }, [completedNextNodeId, session, graphQuery.data]);

  const turnCountForScroll = session?.turns.length ?? 0;
  const discussionCountForScroll = session?.discussionMessages?.length ?? 0;
  const scrolledToHashRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      session?.status === "COMPLETED" &&
      window.location.hash === "#discussion" &&
      scrolledToHashRef.current !== session.id
    ) {
      scrolledToHashRef.current = session.id;
      document
        .getElementById("discussion")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [
    turnCountForScroll,
    streamingBlocks.length,
    discussionCountForScroll,
    discussionStreamingReply,
    session?.id,
    session?.status,
  ]);

  const updateCachedSession = useCallback(
    (updater: (prev: ClassroomSessionDto) => ClassroomSessionDto) => {
      queryClient.setQueryData<ClassroomSessionDto>(
        queryKeys.classroom(sessionId),
        (prev) => (prev ? updater(prev) : prev)
      );
    },
    [queryClient, sessionId]
  );

  const submitDiscussion = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      const current = queryClient.getQueryData<ClassroomSessionDto>(
        queryKeys.classroom(sessionId)
      );
      if (!current || !text || discussionStreaming) return;

      setDiscussionError(null);
      setDiscussionStreaming(true);
      setDiscussionStreamingReply("");

      const tempUserId = `temp-user-${Date.now()}`;
      const optimisticUser = {
        id: tempUserId,
        sessionId: current.id,
        role: "USER" as const,
        contentMarkdown: text,
        createdAt: new Date().toISOString(),
      };

      let currentList = [...(current.discussionMessages ?? []), optimisticUser];
      updateCachedSession((prev) => ({
        ...prev,
        discussionMessages: currentList,
      }));

      try {
        await api.sendDiscussionMessageSse(
          current.id,
          { message: text },
          {
            onUserMessage: (savedUser) => {
              currentList = currentList.map((m) =>
                m.id === tempUserId ? savedUser : m
              );
              updateCachedSession((prev) => ({
                ...prev,
                discussionMessages: currentList,
              }));
            },
            onDelta: (delta) => {
              setDiscussionStreamingReply((prev) => prev + delta);
            },
            onDone: (savedAssistant) => {
              currentList = [...currentList, savedAssistant];
              updateCachedSession((prev) => ({
                ...prev,
                discussionMessages: currentList,
              }));
              setDiscussionStreamingReply("");
            },
            onError: (payload) => {
              setDiscussionError(payload.message);
            },
          }
        );
      } catch (err) {
        setDiscussionError(
          err instanceof Error ? err.message : "课后讨论发送失败，请稍后重试"
        );
        setDiscussionStreamingReply("");
      } finally {
        setDiscussionStreaming(false);
      }
    },
    [discussionStreaming, queryClient, sessionId, updateCachedSession]
  );

  const clearDiscussion = useCallback(async () => {
    const current = queryClient.getQueryData<ClassroomSessionDto>(
      queryKeys.classroom(sessionId)
    );
    if (
      !current ||
      discussionClearing ||
      discussionStreaming ||
      (current.discussionMessages?.length ?? 0) === 0
    ) {
      return;
    }
    setDiscussionClearing(true);
    setDiscussionError(null);
    try {
      await api.clearDiscussionMessages(current.id);
      updateCachedSession((prev) => ({ ...prev, discussionMessages: [] }));
    } catch (err) {
      setDiscussionError(err instanceof Error ? err.message : "清空记录失败");
    } finally {
      setDiscussionClearing(false);
    }
  }, [
    discussionClearing,
    discussionStreaming,
    queryClient,
    sessionId,
    updateCachedSession,
  ]);

  const submitResponse = useCallback(
    async (payload: {
      message: string;
      questionId?: string;
      selectedChoiceIds?: string[];
    }) => {
      const current = queryClient.getQueryData<ClassroomSessionDto>(
        queryKeys.classroom(sessionId)
      );
      if (!current || sending || !payload.message.trim()) return;
      setError(null);
      setSending(true);
      setStreamingBlocks([]);

      const optimisticLearnerTurn = {
        id: `local_${Date.now()}`,
        turnIndex: current.turns.length + 1,
        role: "LEARNER" as const,
        rawText: payload.message.trim(),
        blocks: [],
        strategyUsed: null,
        dampStage: current.dampStage,
        createdAt: new Date().toISOString(),
      };
      updateCachedSession((prev) => ({
        ...prev,
        turns: [...prev.turns, optimisticLearnerTurn],
      }));

      const collectedBlocks: TeachingBlock[] = [];
      const peekFlag = usedPeekThisTurn;
      setPeekingNotes(false);
      setUsedPeekThisTurn(false);

      try {
        await api.respondClassroomSse(
          current.id,
          { ...payload, usedPeek: peekFlag || undefined },
          {
            onStageUpdate: (u) => {
              setStageReason(u.reason);
              updateCachedSession((prev) => ({
                ...prev,
                dampStage: u.dampStage as ClassroomSessionDto["dampStage"],
                activeStrategy: u.activeStrategy as ClassroomSessionDto["activeStrategy"],
                turnCount: u.turnCount,
                feynmanProbeCount: u.feynmanProbeCount ?? prev.feynmanProbeCount,
                inBacktrack: u.inBacktrack,
                backtrackTopic: u.backtrackTopic,
              }));
            },
            onBlock: (blk) => {
              collectedBlocks.push(blk);
              setStreamingBlocks([...collectedBlocks]);
            },
            onMasteryPreview: (m) => {
              updateCachedSession((prev) => ({
                ...prev,
                nodeMasteryScore: m.masteryScore,
                nodeConfidence: m.confidence,
                nodeStatus: m.status as ClassroomSessionDto["nodeStatus"],
                nodeFeynmanExplanation:
                  m.feynmanExplanation !== undefined
                    ? m.feynmanExplanation
                    : prev.nodeFeynmanExplanation,
              }));
            },
            onSessionCompleted: (done) => {
              setCompletedNextNodeId(done.nextRecommendedNodeId);
              updateCachedSession((prev) => ({
                ...prev,
                status: "COMPLETED",
                dampStage: "COMPLETED",
                summaryMarkdown: done.summaryMarkdown,
                flashcards: done.flashcards ?? prev.flashcards,
              }));
              void queryClient.invalidateQueries({ queryKey: queryKeys.goals });
              void queryClient.invalidateQueries({ queryKey: queryKeys.activeSessions });
              void queryClient.invalidateQueries({
                queryKey: queryKeys.graph(current.goalId),
              });
              void queryClient.invalidateQueries({ queryKey: queryKeys.habits });
            },
            onError: (e) => {
              setError(e.message);
            },
            onDone: (d) => {
              updateCachedSession((prev) => ({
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
              }));
              setStreamingBlocks([]);
              void queryClient.invalidateQueries({ queryKey: queryKeys.activeSessions });
            },
          }
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "发送回复失败");
      } finally {
        setSending(false);
      }
    },
    [queryClient, sessionId, sending, updateCachedSession, usedPeekThisTurn]
  );

  const onManualComplete = useCallback(async () => {
    const current = queryClient.getQueryData<ClassroomSessionDto>(
      queryKeys.classroom(sessionId)
    );
    if (!current || sending) return;
    setSending(true);
    try {
      const res = await api.completeClassroom(current.id);
      setCompletedNextNodeId(res.nextRecommendedNodeId);
      updateCachedSession((prev) => ({
        ...prev,
        status: "COMPLETED",
        dampStage: "COMPLETED",
        summaryMarkdown: res.summaryMarkdown,
        nodeMasteryScore: res.masteryScore,
        flashcards: res.flashcards ?? prev.flashcards,
      }));
      void queryClient.invalidateQueries({ queryKey: queryKeys.goals });
      void queryClient.invalidateQueries({ queryKey: queryKeys.activeSessions });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.graph(current.goalId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.habits });
    } catch (err) {
      setError(err instanceof Error ? err.message : "完成本课失败");
    } finally {
      setSending(false);
    }
  }, [queryClient, sessionId, sending, updateCachedSession]);

  async function goNextNode() {
    if (!derivedNextNodeId || goingNext) return;
    setGoingNext(true);
    setError(null);
    try {
      const nextSession = await api.createOrResumeClassroom({
        nodeId: derivedNextNodeId,
        mode: "LEARN",
        forceNew: false,
      });
      queryClient.setQueryData(queryKeys.classroom(nextSession.id), nextSession);
      await navigate({
        to: "/classroom/$sessionId",
        params: { sessionId: nextSession.id },
      });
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
      queryClient.setQueryData(queryKeys.classroom(freshSession.id), freshSession);
      await navigate({
        to: "/classroom/$sessionId",
        params: { sessionId: freshSession.id },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "重新开始本课失败");
      setRestarting(false);
    }
  }

  if (!session) {
    return (
      <main className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center text-sm text-[var(--text-secondary)]">
        {error ||
          (sessionQuery.error instanceof Error
            ? sessionQuery.error.message
            : "正在进入微课堂...")}
      </main>
    );
  }

  const isCompleted = session.status === "COMPLETED";
  const isSoloTestActive =
    !isCompleted &&
    (session.dampStage === "PROVE" || session.mode === "QUICK_REVIEW");
  const hasHistoricalNotesToMask = isSoloTestActive && session.turns.length > 1;
  const isFeynmanFollowUp =
    !isCompleted &&
    session.activeStrategy === "feynman_teachback" &&
    (session.feynmanProbeCount ?? 0) >= 1;

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      {/* Top Classroom Bar */}
      <header className="sticky top-14 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-card)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              to="/goals/$goalId"
              params={{ goalId: session.goalId }}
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
        <div className="min-w-0 flex-1 space-y-5">
          {session.inBacktrack && session.backtrackTopic && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              🔄 堂内前置无缝补课中：我们先花 1–2 轮补齐「{session.backtrackTopic}
              」，补完自动回到「{session.nodeTitle}」。
            </div>
          )}

          {isFeynmanFollowUp && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 text-xs font-medium text-indigo-900 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-200">
              🧒 费曼 2.0 追问轮：AI 正扮演好奇的 12 岁初学者，针对你刚才讲解中的模糊点追问一次「为什么」——讲清这一步即通过费曼检验！
            </div>
          )}

          {isSoloTestActive && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50/80 px-4 py-3 text-xs text-violet-900 dark:border-violet-800/70 dark:bg-violet-950/40 dark:text-violet-200">
              <div className="space-y-0.5">
                <p className="font-semibold">
                  🔒 闭卷独立验收中（打破流畅错觉）
                </p>
                <p className="text-[11px] text-violet-700/90 dark:text-violet-300/90">
                  {hasHistoricalNotesToMask
                    ? peekingNotes
                      ? "你已展开历史笔记（本轮将标记为开卷参考，不计入高分通关）。"
                      : "上方历史讲解已自动遮罩，请脱离笔记独立回忆并作答。"
                    : "请不翻笔记，直接依靠记忆独立完成本轮验收。"}
                </p>
              </div>
              {hasHistoricalNotesToMask && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !peekingNotes;
                    setPeekingNotes(next);
                    if (next) setUsedPeekThisTurn(true);
                  }}
                  className="shrink-0 rounded-lg border border-violet-300 bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100/60 dark:border-violet-700 dark:text-violet-200 dark:hover:bg-violet-900/50"
                >
                  {peekingNotes ? "🔒 重新遮罩笔记" : "👀 偷看一眼笔记"}
                </button>
              )}
            </div>
          )}

          {stageReason && (
            <div className="rounded-lg bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)]">
              💡 教学提示：{stageReason}
            </div>
          )}

          {session.turns.length === 0 && !sending && !isCompleted && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 text-sm text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-semibold">本节微课堂开场内容未生成</p>
              <p className="mt-1 text-xs text-amber-800/90 dark:text-amber-300/90">
                可能是上次进入时模型响应中断导致的空会话。点击下方按钮重新备课即可正常开始。
              </p>
              <button
                type="button"
                onClick={restartCurrentLesson}
                disabled={restarting}
                className="mt-3 rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {restarting ? "正在重新备课..." : "重新生成本课内容"}
              </button>
            </div>
          )}

          {session.turns.map((turn, idx) => {
            const isLatestTutorTurn =
              idx === session.turns.length - 1 && turn.role === "TUTOR";
            const isMaskedHistory =
              hasHistoricalNotesToMask &&
              !peekingNotes &&
              idx < session.turns.length - 1;

            if (isMaskedHistory) {
              return (
                <div
                  key={turn.id}
                  className="relative overflow-hidden rounded-xl border border-dashed border-violet-200/80 bg-[var(--bg-elevated)]/60 px-4 py-2.5 dark:border-violet-800/50"
                >
                  <div className="pointer-events-none select-none blur-sm opacity-35">
                    <p className="truncate text-xs">
                      {turn.role === "LEARNER"
                        ? turn.rawText
                        : `历史讲解内容（第 ${turn.turnIndex} 轮）`}
                    </p>
                  </div>
                  <div className="absolute inset-0 flex items-center justify-between px-4 text-[11px] text-[var(--text-muted)]">
                    <span>
                      🔒 第 {turn.turnIndex} 轮
                      {turn.role === "LEARNER" ? "你的历史回答" : "历史讲解笔记"}
                      已闭卷遮罩
                    </span>
                  </div>
                </div>
              );
            }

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
                {turn.strategyUsed && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    教学策略：
                    {STRATEGY_LABEL[turn.strategyUsed] ?? turn.strategyUsed}
                  </p>
                )}
              </div>
            );
          })}

          {streamingBlocks.length > 0 && (
            <div className="space-y-3">
              {streamingBlocks.map((block) => (
                <TeachingBlockRenderer
                  key={block.id}
                  block={block}
                  disabled
                />
              ))}
            </div>
          )}

          {sending && streamingBlocks.length === 0 && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-xs text-[var(--text-secondary)]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent)]" />
              AI 导师正在为你组织讲解与互动...
            </div>
          )}

          {isCompleted && (
            <>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-6 dark:border-emerald-800/70 dark:bg-emerald-950/40">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                  🎉 本节微课已完成
                </p>
                {session.summaryMarkdown && (
                  <div className="mt-2 space-y-2 text-sm leading-relaxed text-[var(--text-primary)]">
                    <ReactMarkdown
                      remarkPlugins={REMARK_PLUGINS}
                      components={{
                        p: ({ children }) => (
                          <p className="leading-relaxed">{children}</p>
                        ),
                        strong: ({ children }) => (
                          <strong className="font-semibold text-emerald-900 dark:text-emerald-200">
                            {children}
                          </strong>
                        ),
                        ul: ({ children }) => (
                          <ul className="list-disc space-y-1 pl-5">{children}</ul>
                        ),
                        ol: ({ children }) => (
                          <ol className="list-decimal space-y-1 pl-5">{children}</ol>
                        ),
                      }}
                    >
                      {session.summaryMarkdown}
                    </ReactMarkdown>
                  </div>
                )}
                <div className="mt-4 flex flex-wrap gap-2.5 sm:gap-3">
                  {derivedNextNodeId && (
                    <button
                      type="button"
                      onClick={goNextNode}
                      disabled={goingNext || restarting || expandingCurrent}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {goingNext ? "正在准备下一课..." : "进入下一课 →"}
                    </button>
                  )}
                  {canExpandCurrentNode && (
                    <button
                      type="button"
                      onClick={onExpandCurrentNode}
                      disabled={goingNext || restarting || expandingCurrent}
                      className="rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2 text-xs font-semibold text-[var(--accent)] transition hover:opacity-90 disabled:opacity-50"
                    >
                      {expandingCurrent
                        ? "正在拆解细分专题..."
                        : "🔍 深入拆解本节（展开 3 个子专题）"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={restartCurrentLesson}
                    disabled={goingNext || restarting || expandingCurrent}
                    className="rounded-xl border border-emerald-300 bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-700/70 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                  >
                    {restarting ? "正在重新备课..." : "重新学一遍"}
                  </button>
                  <Link
                    to="/goals/$goalId"
                    params={{ goalId: session.goalId }}
                    className="rounded-xl border border-emerald-300 bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-700/70 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                  >
                    返回课程全景
                  </Link>
                </div>

                {session.nodeFeynmanExplanation && (
                  <div className="mt-4 rounded-xl border border-purple-200 bg-purple-50/70 p-3.5 sm:p-4 dark:border-purple-800/70 dark:bg-purple-950/40">
                    <p className="text-xs font-semibold text-purple-800 dark:text-purple-300">
                      🗣️ 我的费曼白话沉淀（已同步至课程大纲）
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed text-purple-950 dark:text-purple-100">
                      “{session.nodeFeynmanExplanation}”
                    </p>
                  </div>
                )}

                {currentNodeChildren.length > 0 && (
                  <div className="mt-4 border-t border-emerald-200/80 pt-4 dark:border-emerald-800/60">
                    <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                      本节已展开的深入子专题（点击直接进入深挖）：
                    </p>
                    <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
                      {currentNodeChildren.map((child) => (
                        <button
                          key={child.id}
                          type="button"
                          disabled={Boolean(startingSubNodeId)}
                          onClick={() => enterSubNodeLesson(child.id)}
                          className="w-full min-w-0 rounded-xl border border-emerald-200 bg-[var(--bg-card)] p-3 text-left transition hover:border-[var(--accent)] disabled:opacity-50 dark:border-emerald-800/60"
                        >
                          <p className="line-clamp-1 text-xs font-semibold text-[var(--text-primary)]">
                            {startingSubNodeId === child.id
                              ? "正在进入..."
                              : child.title}
                          </p>
                          <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                            {child.summary}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <FlashcardDeck cards={session.flashcards ?? []} />

              <PostClassDiscussionPanel
                nodeTitle={session.nodeTitle}
                mistakes={session.mistakes ?? []}
                messages={session.discussionMessages ?? []}
                streaming={discussionStreaming}
                streamingReply={discussionStreamingReply}
                clearing={discussionClearing}
                error={discussionError}
                onAsk={(q) => void submitDiscussion(q)}
                onClear={() => void clearDiscussion()}
              />
            </>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-600 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {!isCompleted ? (
        <ClassroomComposer
          sending={sending}
          masteryScore={session.nodeMasteryScore}
          onSubmit={submitResponse}
          onManualComplete={onManualComplete}
        />
      ) : (
        <DiscussionComposer
          sending={discussionStreaming}
          onSubmit={(q) => void submitDiscussion(q)}
        />
      )}
    </div>
  );
}
