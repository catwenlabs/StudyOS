"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  KnowledgeNodeDto,
  LearnerProfileDto,
  LearningGraphDto,
} from "@studyos/protocol";
import { api, getActiveProfileId } from "@/lib/api";
import { YouthLearningGraph } from "@/components/graph/YouthLearningGraph";
import { ChildQuestMap } from "@/components/graph/ChildQuestMap";

const STATUS_META: Record<
  KnowledgeNodeDto["status"],
  { label: string; className: string }
> = {
  NOT_STARTED: { label: "未开始", className: "bg-slate-100 text-slate-600" },
  IN_PROGRESS: { label: "学习中", className: "bg-blue-50 text-blue-700" },
  NEEDS_REVIEW: { label: "需巩固", className: "bg-amber-100 text-amber-800" },
  MASTERED: { label: "已掌握", className: "bg-emerald-100 text-emerald-700" },
  SKIPPED: { label: "已跳过", className: "bg-slate-100 text-slate-500" },
};

export default function GoalCoursePage({
  params,
}: {
  params: Promise<{ goalId: string }>;
}) {
  const { goalId } = use(params);
  const router = useRouter();
  const [profile, setProfile] = useState<LearnerProfileDto | null>(null);
  const [graph, setGraph] = useState<LearningGraphDto | null>(null);
  const [activeTab, setActiveTab] = useState<"course" | "graph">("course");
  const [selectedNode, setSelectedNode] = useState<KnowledgeNodeDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyNodeId, setBusyNodeId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    try {
      const [meRes, graphRes] = await Promise.all([
        api.me(),
        api.getGraph(goalId),
      ]);
      const activeId = getActiveProfileId();
      const found =
        meRes.profiles.find((p) => p.id === activeId) ?? meRes.profiles[0] ?? null;
      setProfile(found);
      setGraph(graphRes);
      setSelectedNode((prev) =>
        prev
          ? graphRes.nodes.find((n) => n.id === prev.id) ?? graphRes.nodes[0] ?? null
          : graphRes.nodes[0] ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载课程失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [goalId]);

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
      router.push(`/classroom/${session.id}`);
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
      await loadAll();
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
      setGraph(updated);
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
    const prevSelected = selectedNode;

    // Optimistic removal of target + its descendants (zero page flicker)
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
    setGraph({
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
    });
    if (selectedNode && toRemove.has(selectedNode.id)) {
      setSelectedNode(nextNodes[0] ?? null);
    }

    try {
      await api.deleteNode(goalId, node.id);
    } catch (err) {
      // Roll back on failure
      setGraph(prevGraph);
      setSelectedNode(prevSelected);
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
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除课程失败");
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
    if (graph.nodes.length >= 30) return "已达上限";
    return null;
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        正在加载课程...
      </main>
    );
  }

  if (!graph) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16 text-center">
        <p className="text-red-600">{error || "未找到该课程"}</p>
        <Link href="/" className="mt-4 inline-block text-sm text-blue-600 underline">
          返回首页
        </Link>
      </main>
    );
  }

  const isChildTheme = profile?.uiTheme === "CHILD";
  const nextRecommendedNode =
    graph.nodes.find((n) => n.status === "IN_PROGRESS") ??
    graph.nodes.find((n) => n.status === "NEEDS_REVIEW") ??
    graph.nodes.find((n) => n.status === "NOT_STARTED") ??
    graph.nodes[0] ??
    null;

  const progressPct =
    graph.goal.totalNodes > 0
      ? Math.round((graph.goal.masteredNodes / graph.goal.totalNodes) * 100)
      : 0;

  return (
    <div data-theme={profile?.uiTheme ?? "YOUTH"} className="min-h-screen">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-card)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              ← 返回首页
            </Link>
            <span className="text-slate-300">/</span>
            <h1 className="text-lg font-semibold">{graph.goal.title}</h1>
          </div>
          <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
            <span>
              课程进度 {graph.goal.masteredNodes}/{graph.goal.totalNodes}（{progressPct}%）
            </span>
            <button
              type="button"
              onClick={onDeleteCourse}
              className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:border-red-300 hover:bg-red-50"
            >
              删除课程
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-6">
        {/* Course Objective & Target Level Banner */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-xs">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--accent)]">
                AI 定制课程方案
              </p>
              <h2 className="text-xl font-semibold">{graph.goal.title}</h2>
              <p className="text-sm text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--text-primary)]">
                  课程目标：
                </span>
                {graph.goal.objective}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--text-primary)]">
                  学完能达到：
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
                      : "接下来学习"}
                </p>
                <p className="mt-1 truncate text-sm font-semibold">
                  {nextRecommendedNode.title}
                </p>
                <button
                  onClick={() => onStartLesson(nextRecommendedNode)}
                  disabled={busyAction !== null}
                  className="mt-3 w-full rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  {busyNodeId === nextRecommendedNode.id && busyAction === "start"
                    ? "正在进入课堂..."
                    : isChildTheme
                      ? "🚀 马上上课！"
                      : "立即进入课堂 →"}
                </button>
              </div>
            )}
          </div>
        </section>

        {graph.priorMasteredHints.length > 0 && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900">
            ✨ AI 备课已自动衔接你此前掌握的概念（{graph.priorMasteredHints.join("、")}
            ），无需重复学习。
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-600">
            {error}
          </div>
        )}

        {/* Secondary View Switcher: Course Outline (default) vs Knowledge Graph */}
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
              {isChildTheme ? "📚 课程闯关表" : "课程大纲（每节学什么）"}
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
              课程总览图谱
            </button>
          </div>
          <span className="pb-3 text-xs text-[var(--text-secondary)]">
            共 {graph.nodes.length} 节微课
          </span>
        </div>

        {/* Tab 1: Course-first Lesson List / Child Quest Map */}
        {activeTab === "course" ? (
          isChildTheme ? (
            <ChildQuestMap
              nodes={graph.nodes}
              selectedNodeId={selectedNode?.id ?? null}
              onSelectNode={setSelectedNode}
              onStartNode={onStartLesson}
            />
          ) : (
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
                      ? "ml-6 border-dashed border-slate-300"
                      : depth >= 2
                        ? "ml-12 border-dashed border-slate-300"
                        : "border-[var(--border-subtle)]";

                  return (
                    <div
                      key={node.id}
                      className={`flex flex-col justify-between gap-4 rounded-2xl border bg-[var(--bg-card)] p-5 transition sm:flex-row sm:items-center ${indentClass}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-400">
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
                            <span className="text-xs text-slate-500">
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
                          className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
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
                            className="rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs text-[var(--text-secondary)] hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
                          >
                            我已会
                          </button>
                        )}

                        {!expandReason && (
                          <button
                            type="button"
                            onClick={() => onExpand(node)}
                            disabled={isBusy}
                            title="觉得这一课太大？拆成 3 个更细的小步骤"
                            className="rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs text-[var(--text-secondary)] hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
                          >
                            {isBusy && busyAction === "expand" ? "拆分中..." : "拆细"}
                          </button>
                        )}

                        {node.parentNodeId && (
                          <button
                            type="button"
                            onClick={() => onDeleteSubNode(node)}
                            disabled={isBusy}
                            className="rounded-xl border border-red-200 bg-white px-3 py-2 text-xs text-red-600 hover:border-red-300 hover:bg-red-50 disabled:opacity-40"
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
          )
        ) : (
          /* Tab 2: Secondary Knowledge Graph View */
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span>实线箭头：前置依赖</span>
                <span className="text-purple-600">虚线箭头：横向关联</span>
                <span>点击任意节点查看详情或直接进入课堂</span>
              </div>
              <YouthLearningGraph
                nodes={graph.nodes}
                edges={graph.edges}
                selectedNodeId={selectedNode?.id ?? null}
                onSelectNode={setSelectedNode}
              />
            </div>

            <aside className="lg:col-span-4">
              {selectedNode ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent)]">
                      难度 Lv.{selectedNode.difficulty}
                    </span>
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      掌握度 {selectedNode.masteryScore}%
                    </span>
                  </div>

                  <h2 className="mt-3 text-lg font-semibold">
                    {selectedNode.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {selectedNode.summary}
                  </p>

                  <div className="mt-5 space-y-2.5">
                    <button
                      onClick={() => onStartLesson(selectedNode)}
                      disabled={busyAction !== null}
                      className="w-full rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                    >
                      进入课堂
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => onSkip(selectedNode)}
                        disabled={
                          busyAction !== null || selectedNode.status === "SKIPPED"
                        }
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-xs font-medium disabled:opacity-40"
                      >
                        标记我已会
                      </button>

                      <button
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
              ) : null}
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
