import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, X } from "lucide-react";
import type { KnowledgeNodeDto, LearningGraphDto } from "@studyos/protocol";
import { api } from "@/lib/api";
import { graphQueryOptions, queryKeys } from "@/lib/queryClient";

const YouthLearningGraph = lazy(() =>
  import("@/components/graph/YouthLearningGraph").then((mod) => ({
    default: mod.YouthLearningGraph,
  }))
);

const STATUS_META: Record<
  KnowledgeNodeDto["status"],
  { label: string; className: string }
> = {
  NOT_STARTED: {
    label: "未开始",
    className: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  },
  IN_PROGRESS: {
    label: "学习中",
    className: "bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300",
  },
  NEEDS_REVIEW: {
    label: "需巩固",
    className: "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300",
  },
  MASTERED: {
    label: "已掌握",
    className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300",
  },
  SKIPPED: {
    label: "已跳过",
    className: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
  },
};

export function GoalCoursePage() {
  const { goalId } = useParams({ from: "/goals/$goalId" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: graph, isPending, error: loadError } = useQuery(
    graphQueryOptions(goalId)
  );

  const [activeTab, setActiveTab] = useState<"course" | "graph">("course");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [busyNodeId, setBusyNodeId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenFeedback, setRegenFeedback] = useState("");
  const [regenerating, setRegenerating] = useState(false);
  const [regenSeconds, setRegenSeconds] = useState(0);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedNode =
    graph && selectedNodeId
      ? graph.nodes.find((n) => n.id === selectedNodeId) ?? null
      : null;

  useEffect(() => {
    if (!regenerating) {
      setRegenSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRegenSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [regenerating]);

  async function onStartLesson(node: KnowledgeNodeDto) {
    setBusyNodeId(node.id);
    setBusyAction("start");
    setError(null);
    try {
      const session = await api.createOrResumeClassroom({
        nodeId: node.id,
        mode: "LEARN",
        forceNew: false,
      });
      queryClient.setQueryData(queryKeys.classroom(session.id), session);
      void queryClient.invalidateQueries({ queryKey: queryKeys.activeSessions });
      await navigate({
        to: "/classroom/$sessionId",
        params: { sessionId: session.id },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "进入课堂失败");
      setBusyNodeId(null);
      setBusyAction(null);
    }
  }

  async function onSkip(node: KnowledgeNodeDto) {
    setBusyNodeId(node.id);
    setBusyAction("skip");
    setError(null);
    try {
      await api.skipNode(goalId, node.id);
      await queryClient.invalidateQueries({ queryKey: queryKeys.graph(goalId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.goals });
    } catch (err) {
      setError(err instanceof Error ? err.message : "跳过失败");
    } finally {
      setBusyNodeId(null);
      setBusyAction(null);
    }
  }

  async function onExpand(node: KnowledgeNodeDto) {
    setBusyNodeId(node.id);
    setBusyAction("expand");
    setError(null);
    try {
      const updated = await api.expandNode(goalId, node.id);
      queryClient.setQueryData(queryKeys.graph(goalId), updated);
      void queryClient.invalidateQueries({ queryKey: queryKeys.goals });
    } catch (err) {
      setError(err instanceof Error ? err.message : "拆分知识点失败");
    } finally {
      setBusyNodeId(null);
      setBusyAction(null);
    }
  }

  async function onDeleteSubNode(node: KnowledgeNodeDto) {
    if (!graph) return;
    setError(null);
    const prevGraph = graph;

    const toRemove = new Set<string>([node.id]);
    let added = true;
    while (added) {
      added = false;
      for (const n of graph.nodes) {
        if (n.parentNodeId && toRemove.has(n.parentNodeId) && !toRemove.has(n.id)) {
          toRemove.add(n.id);
          added = true;
        }
      }
    }

    const nextNodes = graph.nodes.filter((n) => !toRemove.has(n.id));
    const nextEdges = graph.edges.filter(
      (e) => !toRemove.has(e.sourceNodeId) && !toRemove.has(e.targetNodeId)
    );
    const optimistic: LearningGraphDto = {
      ...graph,
      goal: {
        ...graph.goal,
        totalNodes: nextNodes.length,
        masteredNodes: nextNodes.filter(
          (n) => n.status === "MASTERED" || n.status === "SKIPPED"
        ).length,
      },
      nodes: nextNodes,
      edges: nextEdges,
    };
    queryClient.setQueryData(queryKeys.graph(goalId), optimistic);
    if (selectedNodeId && toRemove.has(selectedNodeId)) {
      setSelectedNodeId(null);
    }

    try {
      await api.deleteNode(goalId, node.id);
      void queryClient.invalidateQueries({ queryKey: queryKeys.goals });
    } catch (err) {
      queryClient.setQueryData(queryKeys.graph(goalId), prevGraph);
      setError(err instanceof Error ? err.message : "删除细化课时失败");
    }
  }

  async function onDeleteCourse() {
    if (!graph) return;
    if (
      !window.confirm(
        `确定要删除课程「${graph.goal.title}」吗？相关学习进度和课堂记录会一并清除。`
      )
    ) {
      return;
    }
    try {
      await api.deleteGoal(goalId);
      queryClient.removeQueries({ queryKey: queryKeys.graph(goalId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.goals });
      void queryClient.invalidateQueries({ queryKey: queryKeys.activeSessions });
      void queryClient.invalidateQueries({ queryKey: queryKeys.todayReviews });
      await navigate({ to: "/", replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除课程失败");
    }
  }

  async function onRegenerateSyllabus(e?: React.FormEvent) {
    e?.preventDefault();
    if (!graph || regenerating) return;
    setRegenerating(true);
    setRegenError(null);
    setError(null);
    try {
      const updated = await api.regenerateGoal(goalId, {
        feedback: regenFeedback.trim() || undefined,
      });
      queryClient.setQueryData(queryKeys.graph(goalId), updated);
      void queryClient.invalidateQueries({ queryKey: queryKeys.goals });
      void queryClient.invalidateQueries({ queryKey: queryKeys.activeSessions });
      void queryClient.invalidateQueries({ queryKey: queryKeys.todayReviews });
      setSelectedNodeId(null);
      setActiveTab("course");
      setRegenFeedback("");
      setRegenOpen(false);
    } catch (err) {
      setRegenError(
        err instanceof Error ? err.message : "重新生成大纲失败，请稍后重试"
      );
    } finally {
      setRegenerating(false);
    }
  }

  function getNodeDepth(node: KnowledgeNodeDto): number {
    if (!graph) return 0;
    const map = new Map(graph.nodes.map((n) => [n.id, n]));
    let depth = 0;
    let cursor = node.parentNodeId;
    while (cursor && depth < 10) {
      depth += 1;
      cursor = map.get(cursor)?.parentNodeId ?? null;
    }
    return depth;
  }

  function getExpandDisabledReason(node: KnowledgeNodeDto): string | null {
    if (!graph) return null;
    if (graph.nodes.some((n) => n.parentNodeId === node.id)) {
      return "已拆细";
    }
    const map = new Map(graph.nodes.map((n) => [n.id, n]));
    let depth = 0;
    let cursor = node.parentNodeId;
    while (cursor && depth < 10) {
      depth += 1;
      cursor = map.get(cursor)?.parentNodeId ?? null;
    }
    if (depth >= 2) return "已是最细粒度";
    if (graph.nodes.length >= 60) return "已达上限";
    return null;
  }

  if (isPending && !graph) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)]">
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-card)]">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
            <div className="h-6 w-52 animate-pulse rounded bg-[var(--bg-elevated)]" />
            <div className="h-6 w-28 animate-pulse rounded bg-[var(--bg-elevated)]" />
          </div>
        </div>
        <main className="mx-auto max-w-6xl space-y-6 px-6 py-6">
          <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6">
            <div className="h-4 w-28 animate-pulse rounded bg-[var(--bg-elevated)]" />
            <div className="h-6 w-64 animate-pulse rounded bg-[var(--bg-elevated)]" />
            <div className="h-4 w-full max-w-xl animate-pulse rounded bg-[var(--bg-elevated)]" />
          </div>
        </main>
      </div>
    );
  }

  if (!graph) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16 text-center">
        <p className="text-red-600 dark:text-red-400">
          {error || (loadError instanceof Error ? loadError.message : "未找到该课程")}
        </p>
        <Link to="/" className="mt-4 inline-block text-sm text-[var(--accent)] underline">
          返回首页
        </Link>
      </main>
    );
  }

  const inProgressNodes = graph.nodes.filter((n) => n.status === "IN_PROGRESS");
  const latestInProgressNode =
    inProgressNodes.length > 0
      ? [...inProgressNodes].sort((a, b) => {
          const ta = a.lastStudiedAt ? Date.parse(a.lastStudiedAt) : 0;
          const tb = b.lastStudiedAt ? Date.parse(b.lastStudiedAt) : 0;
          if (tb !== ta) return tb - ta;
          return b.orderIndex - a.orderIndex;
        })[0]
      : null;

  const nextRecommendedNode =
    latestInProgressNode ??
    graph.nodes.find((n) => n.status === "NOT_STARTED") ??
    graph.nodes.find((n) => n.status === "NEEDS_REVIEW") ??
    graph.nodes[0] ??
    null;

  const progressPct =
    graph.goal.totalNodes > 0
      ? Math.round((graph.goal.masteredNodes / graph.goal.totalNodes) * 100)
      : 0;
  const studiedCount =
    graph.goal.masteredNodes +
    graph.goal.inProgressNodes +
    graph.goal.needsReviewNodes;

  return (
    <div className="min-h-[calc(100vh-3.5rem)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-card)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <h1 className="truncate text-lg font-semibold">{graph.goal.title}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2 text-xs text-[var(--text-secondary)] sm:gap-3">
            <span className="hidden sm:inline">
              课程进度 {graph.goal.masteredNodes}/{graph.goal.totalNodes}（{progressPct}%）
            </span>
            <button
              type="button"
              onClick={() => {
                setRegenError(null);
                setRegenOpen(true);
              }}
              disabled={busyAction !== null || regenerating}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>重新生成大纲</span>
            </button>
            <button
              type="button"
              onClick={onDeleteCourse}
              className="rounded-lg border border-red-200 bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-red-600 hover:border-red-300 hover:bg-red-50 dark:border-red-900/70 dark:text-red-400 dark:hover:border-red-700 dark:hover:bg-red-950/50"
            >
              删除课程
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-6">
        {/* 1-Minute Domain Framework Overview Banner */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-xs">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                  1 分钟全景速览
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  先看清它是干什么的与核心要点，再逐节学习或按需深挖
                </span>
              </div>
              <h2 className="text-xl font-semibold">{graph.goal.title}</h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--text-primary)]">
                  它是干什么的：
                </span>
                {graph.goal.objective}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--text-primary)]">
                  学完能看懂：
                </span>
                {graph.goal.targetLevel}
              </p>
            </div>

            {nextRecommendedNode && (
              <div className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-4 lg:w-80">
                <p className="text-[11px] font-semibold text-[var(--accent)]">
                  {nextRecommendedNode.status === "IN_PROGRESS"
                    ? "继续当前课时"
                    : nextRecommendedNode.status === "NEEDS_REVIEW"
                      ? "优先巩固薄弱点"
                      : "推荐从这里开始"}
                </p>
                <p className="mt-1 truncate text-sm font-semibold">
                  {nextRecommendedNode.title}
                </p>
                <button
                  onClick={() => onStartLesson(nextRecommendedNode)}
                  disabled={busyAction !== null}
                  className="mt-3 w-full rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  {busyNodeId === nextRecommendedNode.id && busyAction === "start"
                    ? "正在进入课堂..."
                    : "开始学习 →"}
                </button>
              </div>
            )}
          </div>

          {/* Key Framework Pillars Strip */}
          {(() => {
            const frameworkNodes = graph.nodes.filter((n) => !n.parentNodeId);
            if (frameworkNodes.length === 0) return null;
            return (
              <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    核心框架要点（共 {frameworkNodes.length} 个主干支柱，点击任意要点直接开讲）
                  </p>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {frameworkNodes.map((node, index) => (
                    <button
                      key={node.id}
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => onStartLesson(node)}
                      className="group flex flex-col items-start rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-3 text-left transition hover:border-[var(--accent)] hover:bg-[var(--bg-card)] disabled:opacity-60"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[var(--accent)]">
                          0{index + 1}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {STATUS_META[node.status].label}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                        {node.title}
                      </p>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {node.summary}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}
        </section>

        {graph.priorMasteredHints.length > 0 && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200">
            ✨ AI 备课已自动衔接你此前掌握的概念（{graph.priorMasteredHints.join("、")}），避免重复讲解。
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-600 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Secondary View Switcher */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)]">
          <div className="flex gap-6">
            <button
              type="button"
              onClick={() => setActiveTab("course")}
              className={`border-b-2 pb-3 text-sm font-semibold transition ${
                activeTab === "course"
                  ? "border-[var(--accent)] text-[var(--accent)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              课程大纲
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("graph")}
              className={`border-b-2 pb-3 text-sm font-semibold transition ${
                activeTab === "graph"
                  ? "border-[var(--accent)] text-[var(--accent)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              知识图谱
            </button>
          </div>
          <span className="pb-3 text-xs text-[var(--text-secondary)]">
            共 {graph.nodes.length} 节微课
          </span>
        </div>

        {/* Tab 1: Course Outline */}
        {activeTab === "course" ? (
          <div className="space-y-3">
            {(() => {
              let topLessonNum = 0;
              return graph.nodes.map((node) => {
                const st = STATUS_META[node.status];
                const expandReason = getExpandDisabledReason(node);
                const depth = getNodeDepth(node);
                const isBusy = busyNodeId === node.id;
                if (depth === 0) topLessonNum += 1;
                const indentClass =
                  depth === 1
                    ? "ml-6 border-dashed border-[var(--border-strong)]"
                    : depth >= 2
                      ? "ml-12 border-dashed border-[var(--border-strong)]"
                      : "border-[var(--border-subtle)]";

                return (
                  <div
                    key={node.id}
                    className={`flex flex-col justify-between gap-4 rounded-2xl border bg-[var(--bg-card)] p-5 transition sm:flex-row sm:items-center ${indentClass}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--text-muted)]">
                          {depth === 0 ? `第 ${topLessonNum} 课` : "↳ 细化"}
                        </span>
                        <h3 className="text-base font-semibold text-[var(--text-primary)]">
                          {node.title}
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${st.className}`}
                        >
                          {st.label}
                        </span>
                        {node.masteryScore > 0 && (
                          <span className="text-xs text-[var(--text-secondary)]">
                            掌握度 {node.masteryScore}%
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        {node.summary}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartLesson(node)}
                        disabled={isBusy}
                        className="rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                      >
                        {isBusy && busyAction === "start"
                          ? "进入中..."
                          : node.status === "MASTERED"
                            ? "再去复习"
                            : "进入课堂"}
                      </button>

                      {node.status !== "SKIPPED" && node.status !== "MASTERED" && (
                        <button
                          type="button"
                          onClick={() => onSkip(node)}
                          disabled={isBusy}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
                        >
                          我已会
                        </button>
                      )}

                      {!expandReason && (
                        <button
                          type="button"
                          onClick={() => onExpand(node)}
                          disabled={isBusy}
                          title="想深入细节？拆出 3 个原理与实战子章节"
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
                        >
                          {isBusy && busyAction === "expand" ? "细化中..." : "细化章节"}
                        </button>
                      )}

                      {node.parentNodeId && (
                        <button
                          type="button"
                          onClick={() => onDeleteSubNode(node)}
                          disabled={isBusy}
                          className="rounded-xl border border-red-200 bg-[var(--bg-card)] px-3 py-2 text-xs text-red-600 hover:border-red-300 hover:bg-red-50 disabled:opacity-40 dark:border-red-900/70 dark:text-red-400 dark:hover:border-red-700 dark:hover:bg-red-950/50"
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        ) : (
          /* Tab 2: Lazy-loaded Knowledge Graph View */
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-12">
              <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                <span>实线箭头：前置依赖</span>
                <span className="text-purple-600 dark:text-purple-400">
                  虚线箭头：横向关联
                </span>
                <span>点击任意节点查看详情或直接进入课堂</span>
              </div>
              <Suspense
                fallback={
                  <div className="flex h-[520px] items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-sm text-[var(--text-secondary)]">
                    正在加载知识图谱...
                  </div>
                }
              >
                <YouthLearningGraph
                  nodes={graph.nodes}
                  edges={graph.edges}
                  selectedNodeId={selectedNode?.id ?? null}
                  onSelectNode={(n) => setSelectedNodeId(n.id)}
                  onClearSelection={() => setSelectedNodeId(null)}
                  overlay={
                    selectedNode ? (
                      <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:p-6">
                        <div
                          className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-strong)] md:hidden"
                          aria-hidden="true"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent)]">
                              难度 Lv.{selectedNode.difficulty}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_META[selectedNode.status].className}`}
                            >
                              {STATUS_META[selectedNode.status].label}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="text-xs font-semibold text-[var(--text-secondary)]">
                              掌握度 {selectedNode.masteryScore}%
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedNodeId(null)}
                              title="收起详情面板"
                              aria-label="收起详情面板"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <h2 className="mt-3 text-lg font-semibold text-[var(--text-primary)]">
                          {selectedNode.title}
                        </h2>
                        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                          {selectedNode.summary}
                        </p>

                        <div className="mt-5 space-y-2.5">
                          <button
                            type="button"
                            onClick={() => onStartLesson(selectedNode)}
                            disabled={busyAction !== null}
                            className="w-full rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                          >
                            进入课堂
                          </button>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => onSkip(selectedNode)}
                              disabled={
                                busyAction !== null ||
                                selectedNode.status === "SKIPPED"
                              }
                              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-xs font-medium disabled:opacity-40"
                            >
                              标记我已会
                            </button>

                            <button
                              type="button"
                              onClick={() => onExpand(selectedNode)}
                              disabled={
                                busyAction !== null ||
                                getExpandDisabledReason(selectedNode) !== null
                              }
                              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-xs font-medium disabled:opacity-40"
                            >
                              {getExpandDisabledReason(selectedNode) ?? "拆细知识点"}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null
                  }
                />
              </Suspense>
            </div>
          </div>
        )}
      </main>

      {regenOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs dark:bg-black/65">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[var(--accent)]">
                  重新规划课程大纲
                </p>
                <h2 className="mt-0.5 text-lg font-semibold text-[var(--text-primary)]">
                  {graph.goal.title}
                </h2>
              </div>
              <button
                type="button"
                disabled={regenerating}
                onClick={() => setRegenOpen(false)}
                aria-label="关闭"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {studiedCount > 0 && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                当前已有 {studiedCount} 节学习记录。重新生成会清空本课程旧的课时进度与课堂记录，以全新大纲从头开始（若生成失败则不会改动现有课程）。
              </div>
            )}

            <form onSubmit={onRegenerateSyllabus} className="mt-4 space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  希望怎么调整？（可选，不填则自动围绕核心概念重构）
                </label>
                <textarea
                  rows={3}
                  maxLength={400}
                  disabled={regenerating}
                  value={regenFeedback}
                  onChange={(e) => setRegenFeedback(e.target.value)}
                  placeholder="例如：去掉泛泛而谈的介绍课，聚焦底层核心机制与实战案例；或者补充某个你最关心的子方向..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-50"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {[
                  "更抓核心概念、去掉空洞水课",
                  "更通俗白话、多结合生活案例",
                  "更深入底层原理与关键机制",
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={regenerating}
                    onClick={() =>
                      setRegenFeedback((prev) =>
                        prev.includes(preset)
                          ? prev
                          : prev.trim()
                            ? `${prev.trim()}；${preset}`
                            : preset
                      )
                    }
                    className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
                  >
                    + {preset}
                  </button>
                ))}
              </div>

              {regenerating && (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-600 dark:border-emerald-800 dark:border-t-emerald-400" />
                      <span>正在重新提炼核心大纲并完成质量审核...</span>
                    </div>
                    <span className="shrink-0 tabular-nums text-emerald-700 dark:text-emerald-300">
                      {regenSeconds}s
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-200/70 dark:bg-emerald-900/70">
                    <div className="animate-indeterminate-bar h-full w-2/5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                  </div>
                </div>
              )}

              {regenError && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/50 dark:text-red-300">
                  {regenError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={regenerating}
                  onClick={() => setRegenOpen(false)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={regenerating}
                  className="rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  {regenerating ? "重新生成中..." : "确认重新生成"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
