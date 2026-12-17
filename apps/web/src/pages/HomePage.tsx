import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ActiveSessionSummaryDto,
  LearningGoalSummaryDto,
  TodayReviewNodeDto,
} from "@studyos/protocol";
import {
  api,
  clearAuthSession,
  getActiveProfileId,
  setActiveProfileId,
} from "@/lib/api";
import {
  activeSessionsQueryOptions,
  goalsQueryOptions,
  meQueryOptions,
  queryKeys,
  todayReviewsQueryOptions,
  topicRecommendationsQueryOptions,
} from "@/lib/queryClient";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

const STAGE_TEXT: Record<string, string> = {
  DIAGNOSE: "摸底了解",
  ANCHOR: "建立直觉",
  MASTER: "深入互动",
  PROVE: "实战检验",
  COMPLETED: "已完成",
};

const GOAL_SORT_STORAGE_KEY = "studyos_goal_sort";
type GoalSort = "recent" | "created" | "progress" | "title";

const FALLBACK_HOT_TOPICS = [
  "AI Agent 架构与工作流",
  "具身智能与人形机器人",
  "稳定币与跨境支付",
  "GPU 算力与 HBM 显存",
  "MCP 协议与工具调用",
  "可控核聚变原理",
  "博弈论与激励设计",
  "GLP-1 与代谢调控机制",
  "低空经济与 eVTOL",
  "现代密码学与零知识证明",
];

function normalizeTopic(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s\-_/·•—:：,，.。、()（）[\]【】《》"'`!?！？]+/g, "")
    .trim();
}

function isTopicLearned(candidate: string, learnedTitles: string[]): boolean {
  const normCandidate = normalizeTopic(candidate);
  if (!normCandidate) return false;
  return learnedTitles.some((title) => {
    const normTitle = normalizeTopic(title);
    if (!normTitle) return false;
    return (
      normCandidate === normTitle ||
      (normTitle.length >= 2 && normCandidate.includes(normTitle)) ||
      (normCandidate.length >= 2 && normTitle.includes(normCandidate))
    );
  });
}

function getSavedGoalSort(): GoalSort {
  const saved = window.localStorage.getItem(GOAL_SORT_STORAGE_KEY);
  return saved === "created" || saved === "progress" || saved === "title"
    ? saved
    : "recent";
}

export function HomePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const meQuery = useQuery(meQueryOptions());
  const account = meQuery.data?.account ?? null;
  const profiles = meQuery.data?.profiles ?? [];
  const savedProfileId = getActiveProfileId();
  const activeProfile =
    profiles.find((p) => p.id === savedProfileId) ??
    profiles.find((p) => p.isDefault) ??
    profiles[0] ??
    null;

  useEffect(() => {
    if (activeProfile && activeProfile.id !== getActiveProfileId()) {
      setActiveProfileId(activeProfile.id);
    }
  }, [activeProfile]);

  useEffect(() => {
    if (meQuery.isError) {
      clearAuthSession();
      queryClient.clear();
      void navigate({ to: "/login", replace: true });
    }
  }, [meQuery.isError, navigate, queryClient]);

  const dataEnabled = Boolean(activeProfile);
  const goalsQuery = useQuery({ ...goalsQueryOptions(), enabled: dataEnabled });
  const sessionsQuery = useQuery({
    ...activeSessionsQueryOptions(),
    enabled: dataEnabled,
  });
  const reviewsQuery = useQuery({
    ...todayReviewsQueryOptions(),
    enabled: dataEnabled,
  });
  const recommendationsQuery = useQuery({
    ...topicRecommendationsQueryOptions(activeProfile?.id ?? ""),
    enabled: dataEnabled,
  });

  const goals = goalsQuery.data ?? [];
  const recommendedTopics = useMemo(() => {
    const learnedTitles = goals.map((g) => g.title);
    const serverTopics = (recommendationsQuery.data?.topics ?? []).map(
      (item) => item.topic
    );
    const merged = [...serverTopics, ...FALLBACK_HOT_TOPICS];
    const unique: string[] = [];
    for (const topic of merged) {
      if (isTopicLearned(topic, learnedTitles)) continue;
      if (unique.some((existing) => normalizeTopic(existing) === normalizeTopic(topic))) {
        continue;
      }
      unique.push(topic);
      if (unique.length >= 8) break;
    }
    return unique;
  }, [goals, recommendationsQuery.data?.topics]);

  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [goalSort, setGoalSort] = useState<GoalSort>(getSavedGoalSort);
  const [workbenchTab, setWorkbenchTab] = useState<"continue" | "review">("continue");
  const [workbenchTabTouched, setWorkbenchTabTouched] = useState(false);
  const [workbenchExpanded, setWorkbenchExpanded] = useState(false);
  const sortedGoals = [...goals].sort((a, b) => {
    if (goalSort === "recent") {
      return (
        (b.lastStudiedAt ? Date.parse(b.lastStudiedAt) : 0) -
        (a.lastStudiedAt ? Date.parse(a.lastStudiedAt) : 0)
      );
    }
    if (goalSort === "created") {
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    if (goalSort === "progress") {
      const progressA = a.totalNodes ? a.masteredNodes / a.totalNodes : 0;
      const progressB = b.totalNodes ? b.masteredNodes / b.totalNodes : 0;
      return progressB - progressA;
    }
    return a.title.localeCompare(b.title, "zh-CN");
  });
  const activeSessions = sessionsQuery.data ?? [];
  const todayReviews = reviewsQuery.data ?? [];

  const [newTitle, setNewTitle] = useState("");
  const [newObjective, setNewObjective] = useState("");
  const [creatingGoal, setCreatingGoal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pre-course lightweight diagnostic modal state
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagHistory, setDiagHistory] = useState<
    Array<{ role: "tutor" | "learner"; text: string }>
  >([]);
  const [diagChoices, setDiagChoices] = useState<string[]>([]);
  const [diagInput, setDiagInput] = useState("");
  const [diagStatusText, setDiagStatusText] = useState<string | null>(null);
  const [diagProfileSavedHint, setDiagProfileSavedHint] = useState<string | null>(
    null
  );
  const [creatingSeconds, setCreatingSeconds] = useState(0);

  useEffect(() => {
    setPlaceholderIndex(0);
    setWorkbenchTabTouched(false);
    setWorkbenchExpanded(false);
  }, [activeProfile?.id]);

  useEffect(() => {
    if (workbenchTabTouched) return;
    if (activeSessions.length === 0 && todayReviews.length > 0) {
      setWorkbenchTab("review");
    } else if (activeSessions.length > 0) {
      setWorkbenchTab("continue");
    }
  }, [activeSessions.length, todayReviews.length, workbenchTabTouched]);

  useEffect(() => {
    if (recommendedTopics.length <= 1 || newTitle.length > 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setPlaceholderIndex((prev) => (prev + 1) % recommendedTopics.length);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [recommendedTopics.length, newTitle.length]);

  const currentRecommendedTopic =
    recommendedTopics.length > 0
      ? recommendedTopics[placeholderIndex % recommendedTopics.length]
      : null;

  const dynamicPlaceholder = currentRecommendedTopic
    ? `想学什么？试试热门：${currentRecommendedTopic}`
    : "想学什么？输入你想探索的新领域";

  useEffect(() => {
    if (!creatingGoal) {
      setCreatingSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setCreatingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [creatingGoal]);

  async function createAndEnterCourse(diagnosticContext?: string) {
    setCreatingGoal(true);
    setDiagStatusText("正在为你提炼核心知识框架与学习路线...");
    setError(null);
    try {
      const graph = await api.createGoal({
        title: newTitle.trim(),
        objective: newObjective.trim() || undefined,
        diagnosticContext,
      });
      queryClient.setQueryData(queryKeys.graph(graph.goal.id), graph);
      void queryClient.invalidateQueries({ queryKey: queryKeys.goals });
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      if (activeProfile) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.topicRecommendations(activeProfile.id),
        });
      }

      await navigate({
        to: "/goals/$goalId",
        params: { goalId: graph.goal.id },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建课程失败");
      setCreatingGoal(false);
      setDiagStatusText(null);
    }
  }

  async function onCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setError(null);
    setDiagOpen(true);
    setDiagHistory([]);
    setDiagChoices([]);
    setDiagInput("");
    setDiagStatusText(null);
    setDiagProfileSavedHint(null);
    setDiagLoading(true);
    try {
      const res = await api.diagnoseCourse({
        title: newTitle.trim(),
        objective: newObjective.trim() || undefined,
        history: [],
      });
      setDiagHistory([{ role: "tutor", text: res.tutorMessage }]);
      setDiagChoices(res.quickChoices);
    } catch (err) {
      setError(err instanceof Error ? err.message : "启动课前摸底失败");
      setDiagOpen(false);
    } finally {
      setDiagLoading(false);
    }
  }

  async function submitDiagnosticReply(replyText: string) {
    const trimmed = replyText.trim();
    if (!trimmed || diagLoading || creatingGoal) return;
    const nextHistory = [
      ...diagHistory,
      { role: "learner" as const, text: trimmed },
    ];
    setDiagHistory(nextHistory);
    setDiagInput("");
    setDiagChoices([]);
    setDiagLoading(true);
    setError(null);
    try {
      const res = await api.diagnoseCourse({
        title: newTitle.trim(),
        objective: newObjective.trim() || undefined,
        history: nextHistory,
      });
      setDiagHistory((prev) => [
        ...prev,
        { role: "tutor", text: res.tutorMessage },
      ]);
      if (res.profileUpdated?.identity) {
        setDiagProfileSavedHint(res.profileUpdated.identity);
        void queryClient.invalidateQueries({ queryKey: queryKeys.me });
        void queryClient.invalidateQueries({ queryKey: queryKeys.profiles });
      }
      if (res.readyToDesign) {
        await createAndEnterCourse(res.diagnosticContext ?? undefined);
      } else {
        setDiagChoices(res.quickChoices);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "课前摸底失败");
    } finally {
      setDiagLoading(false);
    }
  }

  async function startQuickReview(nodeId: string) {
    try {
      const session = await api.createOrResumeClassroom({
        nodeId,
        mode: "QUICK_REVIEW",
        forceNew: true,
      });
      queryClient.setQueryData(queryKeys.classroom(session.id), session);
      await navigate({
        to: "/classroom/$sessionId",
        params: { sessionId: session.id },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "启动快速复习失败");
    }
  }

  async function onDeleteGoal(
    e: React.MouseEvent,
    goal: LearningGoalSummaryDto
  ) {
    e.preventDefault();
    e.stopPropagation();
    if (
      !window.confirm(
        `确定要删除课程「${goal.title}」吗？相关学习进度和课堂记录会一并清除。`
      )
    ) {
      return;
    }

    const prevGoals = queryClient.getQueryData<LearningGoalSummaryDto[]>(queryKeys.goals);
    const prevSessions = queryClient.getQueryData<ActiveSessionSummaryDto[]>(
      queryKeys.activeSessions
    );
    const prevReviews = queryClient.getQueryData<TodayReviewNodeDto[]>(
      queryKeys.todayReviews
    );

    queryClient.setQueryData<LearningGoalSummaryDto[]>(queryKeys.goals, (prev) =>
      (prev ?? []).filter((g) => g.id !== goal.id)
    );
    queryClient.setQueryData<ActiveSessionSummaryDto[]>(
      queryKeys.activeSessions,
      (prev) => (prev ?? []).filter((s) => s.goalId !== goal.id)
    );
    queryClient.setQueryData<TodayReviewNodeDto[]>(queryKeys.todayReviews, (prev) =>
      (prev ?? []).filter((r) => r.goalId !== goal.id)
    );

    try {
      await api.deleteGoal(goal.id);
      queryClient.removeQueries({ queryKey: queryKeys.graph(goal.id) });
      if (activeProfile) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.topicRecommendations(activeProfile.id),
        });
      }
    } catch (err) {
      queryClient.setQueryData(queryKeys.goals, prevGoals);
      queryClient.setQueryData(queryKeys.activeSessions, prevSessions);
      queryClient.setQueryData(queryKeys.todayReviews, prevReviews);
      setError(err instanceof Error ? err.message : "删除课程失败");
    }
  }

  function onLogout() {
    clearAuthSession();
    queryClient.clear();
    void navigate({ to: "/login", replace: true });
  }

  if (!activeProfile || !account) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-[var(--text-secondary)]">
        正在进入 StudyOS...
      </main>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 h-14 border-b border-[var(--border-subtle)] bg-[var(--bg-card)]/95 backdrop-blur">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="text-lg font-bold tracking-tight text-[var(--accent)] transition hover:opacity-80"
            >
              StudyOS
            </Link>
          </div>

          {/* Desktop Nav */}
          <nav className="hidden items-center gap-3 text-sm md:flex">
            <Link
              to="/habits"
              className="rounded-lg px-2.5 py-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-page)] hover:text-[var(--text-primary)]"
            >
              学习画像
            </Link>
            <Link
              to="/reports/$profileId"
              params={{ profileId: activeProfile.id }}
              className="rounded-lg px-2.5 py-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-page)] hover:text-[var(--text-primary)]"
            >
              学习报告
            </Link>
            <Link
              to="/settings"
              className="rounded-lg px-2.5 py-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-page)] hover:text-[var(--text-primary)]"
            >
              模型设置
            </Link>
            <span className="text-xs text-[var(--text-secondary)]">
              配额 {account.todayLlmCalls}/{account.dailyLlmQuota}
            </span>
            <ThemeToggle />
            <Link
              to="/profiles"
              className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1.5 font-medium transition hover:border-[var(--accent)]"
            >
              <span>{activeProfile.avatar}</span>
              <span>{activeProfile.name}</span>
              <span className="text-xs text-[var(--text-secondary)]">
                ({profiles.length})
              </span>
            </Link>
            <button
              onClick={onLogout}
              className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              退出
            </button>
          </nav>

          {/* Mobile Right Controls */}
          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle variant="cycle" />
            <Link
              to="/profiles"
              className="flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-page)] px-2.5 py-1 text-xs font-medium"
            >
              <span>{activeProfile.avatar}</span>
              <span className="max-w-[72px] truncate">{activeProfile.name}</span>
            </Link>
            <button
              type="button"
              aria-label="展开菜单"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-2.5 py-1.5 text-sm font-medium text-[var(--text-primary)]"
            >
              {mobileMenuOpen ? "✕" : "☰"}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 md:hidden">
            <div className="grid grid-cols-3 gap-2 text-center text-xs font-medium">
              <Link
                to="/habits"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] py-2.5 text-[var(--text-primary)]"
              >
                学习画像
              </Link>
              <Link
                to="/reports/$profileId"
                params={{ profileId: activeProfile.id }}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] py-2.5 text-[var(--text-primary)]"
              >
                学习报告
              </Link>
              <Link
                to="/settings"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] py-2.5 text-[var(--text-primary)]"
              >
                模型设置
              </Link>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
              <span className="text-xs text-[var(--text-secondary)]">外观主题</span>
              <ThemeToggle showLabels />
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>
                今日 AI 配额：{account.todayLlmCalls}/{account.dailyLlmQuota}
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="font-medium text-red-600 dark:text-red-400"
              >
                退出登录
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:space-y-8 sm:px-6 sm:py-8">
        {/* Quick Goal Creator */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-xs sm:p-8">
          <h1 className="text-2xl font-semibold">
            {activeProfile.name}，今天想学哪个领域？
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            输入任何想了解的行业、学科或热门知识点，AI 导师会为你规划系统课程并带学，细节可随时按章节展开。
          </p>

          <form onSubmit={onCreateGoal} className="mt-5 grid gap-3 sm:grid-cols-12">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Tab" &&
                  !newTitle.trim() &&
                  currentRecommendedTopic
                ) {
                  e.preventDefault();
                  setNewTitle(currentRecommendedTopic);
                }
              }}
              placeholder={dynamicPlaceholder}
              className="w-full min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-4 py-3 text-sm outline-none focus:border-[var(--accent)] sm:col-span-5"
            />
            <input
              type="text"
              value={newObjective}
              onChange={(e) => setNewObjective(e.target.value)}
              placeholder="希望达到什么程度？（可选）"
              className="w-full min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-4 py-3 text-sm outline-none focus:border-[var(--accent)] sm:col-span-5"
            />
            <button
              type="submit"
              disabled={creatingGoal}
              className="rounded-xl bg-[var(--accent-solid)] px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 sm:col-span-2"
            >
              {creatingGoal ? "正在备课..." : "开始学习"}
            </button>
          </form>

          {error && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </p>
          )}
        </section>

        {/* Continue Learning & Today's Reviews (Unified Tabbed Workbench) */}
        {activeSessions.length === 0 && todayReviews.length === 0 ? (
          <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-5 py-3.5 text-xs text-[var(--text-secondary)]">
            <span>
              ✨ 暂无进行中的微课堂，今天也没有到期复习的知识点，从上方探索新领域或选择下方课程开始吧。
            </span>
          </div>
        ) : (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="今日学习"
                className="inline-flex max-w-full flex-wrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={workbenchTab === "continue"}
                  onClick={() => {
                    setWorkbenchTab("continue");
                    setWorkbenchTabTouched(true);
                    setWorkbenchExpanded(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    workbenchTab === "continue"
                      ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>继续上次学习</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                      workbenchTab === "continue"
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                    }`}
                  >
                    {activeSessions.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workbenchTab === "review"}
                  onClick={() => {
                    setWorkbenchTab("review");
                    setWorkbenchTabTouched(true);
                    setWorkbenchExpanded(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    workbenchTab === "review"
                      ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>今日待复习</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                      todayReviews.length > 0
                        ? "bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300"
                        : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                    }`}
                  >
                    {todayReviews.length}
                  </span>
                </button>
              </div>

              {(() => {
                const currentTotal =
                  workbenchTab === "continue"
                    ? activeSessions.length
                    : todayReviews.length;
                if (currentTotal <= 3) return null;
                return (
                  <button
                    type="button"
                    onClick={() => setWorkbenchExpanded((v) => !v)}
                    className="text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    {workbenchExpanded ? "收起" : `展开全部 (${currentTotal})`}
                  </button>
                );
              })()}
            </div>

            {workbenchTab === "continue" ? (
              activeSessions.length === 0 ? (
                <p className="mt-4 text-sm text-[var(--text-secondary)]">
                  暂无进行中的微课堂，在下方选择一个课程开始吧。
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {(workbenchExpanded
                    ? activeSessions
                    : activeSessions.slice(0, 3)
                  ).map((s) => (
                    <Link
                      key={s.id}
                      to="/classroom/$sessionId"
                      params={{ sessionId: s.id }}
                      className="group flex min-w-0 flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-4 transition hover:border-[var(--accent)]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                          {s.nodeTitle}
                        </p>
                        <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
                          {s.goalTitle}
                        </p>
                      </div>
                      <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
                        <span className="truncate text-[var(--text-muted)]">
                          {STAGE_TEXT[s.dampStage] ?? "学习中"} · 已互动 {s.turnCount} 轮
                        </span>
                        <span className="shrink-0 font-semibold text-[var(--accent)]">
                          继续 →
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )
            ) : todayReviews.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-secondary)]">
                今天没有到期复习的知识点，继续探索新内容吧！
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(workbenchExpanded
                  ? todayReviews
                  : todayReviews.slice(0, 3)
                ).map((r) => (
                  <div
                    key={r.nodeId}
                    className="flex min-w-0 flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-800/60 dark:bg-amber-950/35"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {r.nodeTitle}
                      </p>
                      <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
                        {r.goalTitle} · 掌握度 {r.masteryScore}%
                      </p>
                    </div>
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-amber-700 dark:text-amber-300">
                        {r.status === "NEEDS_REVIEW" ? "薄弱待巩固" : "间隔复习到期"}
                      </span>
                      <button
                        type="button"
                        onClick={() => startQuickReview(r.nodeId)}
                        className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500"
                      >
                        3 分钟快测
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Goals List */}
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">我的课程</h2>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                排序
                <select
                  value={goalSort}
                  onChange={(event) => {
                    const nextSort = event.target.value as GoalSort;
                    setGoalSort(nextSort);
                    window.localStorage.setItem(GOAL_SORT_STORAGE_KEY, nextSort);
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-1.5 text-[var(--text-primary)]"
                >
                  <option value="recent">最近学习</option>
                  <option value="created">创建时间</option>
                  <option value="progress">学习进度</option>
                  <option value="title">课程名称</option>
                </select>
              </label>
              <span className="text-xs text-[var(--text-secondary)]">
                共 {goals.length} 个主题
              </span>
            </div>
          </div>

          {goals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] p-10 text-center text-sm text-[var(--text-secondary)]">
              还没有创建学习主题。在上方输入框写下你最想学的一个领域吧！
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {sortedGoals.map((g) => {
                const pct =
                  g.totalNodes > 0
                    ? Math.round((g.masteredNodes / g.totalNodes) * 100)
                    : 0;
                return (
                  <div
                    key={g.id}
                    className="group relative flex min-w-0 flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--accent)]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold group-hover:text-[var(--accent)]">
                          <Link
                            to="/goals/$goalId"
                            params={{ goalId: g.id }}
                            className="after:absolute after:inset-0 focus:outline-none"
                          >
                            {g.title}
                          </Link>
                        </h3>
                        <button
                          type="button"
                          onClick={(e) => onDeleteGoal(e, g)}
                          className="relative z-10 shrink-0 rounded-md px-2 py-0.5 text-xs text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                        >
                          删除
                        </button>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                        {g.objective}
                      </p>
                    </div>
                    <div className="mt-5">
                      <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                        <span>
                          已掌握 {g.masteredNodes}/{g.totalNodes} 节点
                        </span>
                        <span className="font-semibold text-[var(--accent)]">
                          {pct}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Pre-course 1-minute Diagnostic Modal */}
      {diagOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs dark:bg-black/65">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[var(--accent)]">
                  课前 1 分钟摸底 · {newTitle}
                </p>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  先聊两句，为你量身定制最舒服的学习路线
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={creatingGoal}
                  onClick={() =>
                    createAndEnterCourse(
                      "学习者选择跳过摸底，希望短时间内快速建立该领域的全局框架，请使用通俗直白的语言讲清核心概念、用途与要点，避免晦涩术语堆砌。"
                    )
                  }
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
                >
                  跳过摸底，立即生成框架
                </button>
                <button
                  type="button"
                  disabled={creatingGoal}
                  onClick={() => setDiagOpen(false)}
                  className="rounded-lg px-2 py-1 text-sm text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {diagHistory.map((item, idx) => (
                <div
                  key={idx}
                  className={`flex ${
                    item.role === "learner" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      item.role === "learner"
                        ? "rounded-br-sm bg-[var(--accent-solid)] text-white"
                        : "rounded-bl-sm bg-[var(--bg-page)] text-[var(--text-primary)]"
                    }`}
                  >
                    {item.text}
                  </div>
                </div>
              ))}

              {diagProfileSavedHint && (
                <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-2 text-xs text-blue-800 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-200">
                  已记住你的身份「{diagProfileSavedHint}」，后续课程举例子会更贴近你的场景（随时可在学习画像中修改）。
                </div>
              )}

              {diagLoading && !diagStatusText && (
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
                  <span>AI 导师正在思考问题...</span>
                </div>
              )}

              {diagStatusText && (
                <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3.5 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 text-xs font-medium">
                      <span className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-600 dark:border-emerald-800 dark:border-t-emerald-400" />
                      <span>{diagStatusText}</span>
                    </div>
                    <span className="shrink-0 text-[11px] tabular-nums text-emerald-700 dark:text-emerald-300">
                      已耗时 {creatingSeconds}s
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-200/70 dark:bg-emerald-900/70">
                    <div className="animate-indeterminate-bar h-full w-2/5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                  </div>
                </div>
              )}

              {diagChoices.length > 0 && !diagLoading && !creatingGoal && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {diagChoices.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      onClick={() => submitDiagnosticReply(choice)}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                    >
                      {choice}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!creatingGoal && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitDiagnosticReply(diagInput);
                }}
                className="flex gap-2 border-t border-[var(--border-subtle)] px-4 py-3"
              >
                <input
                  type="text"
                  value={diagInput}
                  onChange={(e) => setDiagInput(e.target.value)}
                  disabled={diagLoading}
                  placeholder="可以直接点上面选项，或随便聊聊你的基础..."
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2 text-sm outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  disabled={diagLoading || !diagInput.trim()}
                  className="shrink-0 rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40"
                >
                  发送
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
