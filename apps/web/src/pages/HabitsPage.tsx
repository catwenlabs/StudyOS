import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  FeedbackStyle,
  PacePreference,
  TeachingStrategy,
} from "@studyos/protocol";
import { api, getActiveProfileId } from "@/lib/api";
import { habitsQueryOptions, meQueryOptions, queryKeys } from "@/lib/queryClient";

const IDENTITY_PRESETS = [
  "软件工程师",
  "产品经理",
  "设计师",
  "运营 / 市场",
  "高校学生",
  "创业者 / 管理者",
];

const STRATEGY_NAMES: Record<TeachingStrategy, string> = {
  direct_explain: "分步直讲",
  analogy_story: "兴趣类比 / 故事",
  socratic_probe: "苏格拉底追问",
  feynman_teachback: "费曼反向教学",
  contrast_boundary: "相似概念对比",
  counterexample_shock: "反例冲击",
  visual_chart: "图表 / 公式推导",
  prerequisite_backtrack: "前置补课",
};

const EDITABLE_STRATEGIES: TeachingStrategy[] = [
  "analogy_story",
  "socratic_probe",
  "feynman_teachback",
  "direct_explain",
  "contrast_boundary",
  "counterexample_shock",
  "visual_chart",
];

export function HabitsPage() {
  const queryClient = useQueryClient();
  const { data: habit } = useQuery(habitsQueryOptions());
  const { data: me } = useQuery(meQueryOptions());

  const profiles = me?.profiles ?? [];
  const savedProfileId = getActiveProfileId();
  const activeProfile =
    profiles.find((p) => p.id === savedProfileId) ??
    profiles.find((p) => p.isDefault) ??
    profiles[0] ??
    null;

  const [identity, setIdentity] = useState("");
  const [backgroundBio, setBackgroundBio] = useState("");
  const [profileInitialized, setProfileInitialized] = useState(false);

  const [interests, setInterests] = useState<string[]>([]);
  const [newInterest, setNewInterest] = useState("");
  const [strategies, setStrategies] = useState<TeachingStrategy[]>([]);
  const [pace, setPace] = useState<PacePreference>("BALANCED");
  const [feedback, setFeedback] = useState<FeedbackStyle>("ENCOURAGING");
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!activeProfile || profileInitialized) return;
    setIdentity(activeProfile.identity ?? "");
    setBackgroundBio(activeProfile.backgroundBio ?? "");
    setProfileInitialized(true);
  }, [activeProfile, profileInitialized]);

  useEffect(() => {
    if (!habit || initialized) return;
    setInterests(
      habit.interestAnchors
        .map((x) => x.trim().slice(0, 24))
        .filter(Boolean)
        .slice(0, 8)
    );
    setStrategies(
      habit.preferredStrategies
        .filter((s): s is TeachingStrategy =>
          EDITABLE_STRATEGIES.includes(s as TeachingStrategy)
        )
        .slice(0, 5)
    );
    setPace(habit.pacePreference);
    setFeedback(habit.feedbackStyle);
    setInitialized(true);
  }, [habit, initialized]);

  function addInterest() {
    const val = newInterest.trim().slice(0, 24);
    if (!val || interests.includes(val) || interests.length >= 8) return;
    setInterests((prev) => [...prev, val]);
    setNewInterest("");
  }

  function toggleStrategy(s: TeachingStrategy) {
    setStrategies((prev) =>
      prev.includes(s)
        ? prev.filter((x) => x !== s)
        : prev.length < 5
          ? [...prev, s]
          : prev
    );
  }

  async function onSave() {
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);

    const pendingInterest = newInterest.trim().slice(0, 24);
    const nextInterests = Array.from(
      new Set(
        [
          ...interests,
          ...(pendingInterest && interests.length < 8 ? [pendingInterest] : []),
        ]
          .map((x) => x.trim().slice(0, 24))
          .filter(Boolean)
      )
    ).slice(0, 8);
    const nextStrategies = strategies
      .filter((s) => EDITABLE_STRATEGIES.includes(s))
      .slice(0, 5);

    try {
      const [updated] = await Promise.all([
        api.updateHabits({
          interestAnchors: nextInterests,
          preferredStrategies: nextStrategies,
          pacePreference: pace,
          feedbackStyle: feedback,
        }),
        activeProfile
          ? api.updateProfile(activeProfile.id, {
              identity: identity.trim() || null,
              backgroundBio: backgroundBio.trim() || null,
            })
          : Promise.resolve(null),
      ]);
      setInterests(updated.interestAnchors);
      setNewInterest("");
      queryClient.setQueryData(queryKeys.habits, updated);
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      void queryClient.invalidateQueries({ queryKey: queryKeys.profiles });
      setSavedMsg("已保存并锁定！下次开课时 AI 导师会自动结合你的身份与习性来讲课。");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "保存失败，请检查网络或稍后重试。"
      );
    } finally {
      setSaving(false);
    }
  }

  if (!habit) {
    return (
      <main className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center text-sm text-[var(--text-secondary)]">
        正在加载学习习性画像...
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
          AI 眼中的学习画像
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          每次微课堂结算后自动增量沉淀，你也可以手动微调并锁定偏好。
        </p>
      </div>

      <div className="space-y-6">
        <section className="rounded-2xl border border-blue-200 bg-blue-50/50 p-6 dark:border-blue-900/60 dark:bg-blue-950/35">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
            AI 总结
          </p>
          <p className="mt-2 text-base leading-relaxed text-[var(--text-primary)]">
            {habit.summaryForUser}
          </p>
          {habit.commonPitfalls.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {habit.commonPitfalls.map((p) => (
                <span
                  key={p}
                  className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                >
                  常见卡点：{p}
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-xs">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            个人身份与背景（让课程案例贴近你的日常）
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            留空也没关系；如果未填写，AI 会在首次建课摸底时顺手向你了解。
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {IDENTITY_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setIdentity(preset)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  identity === preset
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]">
                身份 / 职业或专业
              </label>
              <input
                type="text"
                maxLength={60}
                value={identity}
                onChange={(e) => setIdentity(e.target.value)}
                placeholder="例如：前端工程师 / 大三金融专业 / 咖啡店主"
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]">
                一句话背景补充（选填）
              </label>
              <input
                type="text"
                maxLength={200}
                value={backgroundBio}
                onChange={(e) => setBackgroundBio(e.target.value)}
                placeholder="例如：平时做 B 端 SaaS，数学基础一般"
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-xs">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            个人兴趣类比锚点（打比方时优先使用，最多 8 个）
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            例如：篮球、游戏、咖啡店、软件架构、投资等（AI 打比方时会优先用你熟悉的领域）。
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {interests.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => setInterests((prev) => prev.filter((x) => x !== tag))}
                  className="text-emerald-600 hover:text-emerald-950 dark:text-emerald-400 dark:hover:text-emerald-200"
                >
                  ×
                </button>
              </span>
            ))}
          </div>

          <div className="mt-3 flex gap-2">
            <input
              type="text"
              maxLength={24}
              value={newInterest}
              onChange={(e) => setNewInterest(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addInterest();
                }
              }}
              placeholder="输入兴趣标签后回车"
              className="flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              onClick={addInterest}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              添加
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-xs">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            高接受度教学方法（最多选 5 个）
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {EDITABLE_STRATEGIES.map((s) => {
              const active = strategies.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleStrategy(s)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-white"
                      : "border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {STRATEGY_NAMES[s]}
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]">
                讲解节奏与篇幅偏好
              </label>
              <select
                value={pace}
                onChange={(e) => setPace(e.target.value as PacePreference)}
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                <option value="CONCISE">精炼快节奏（小步快跑）</option>
                <option value="BALANCED">均衡适中</option>
                <option value="DETAILED">详尽透彻（讲透细节）</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]">
                导师反馈语气
              </label>
              <select
                value={feedback}
                onChange={(e) => setFeedback(e.target.value as FeedbackStyle)}
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                <option value="ENCOURAGING">温和鼓励型</option>
                <option value="DIRECT">直击痛点型（直接指错）</option>
                <option value="PLAYFUL">轻松幽默型</option>
              </select>
            </div>
          </div>

          {errorMsg && (
            <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
              {errorMsg}
            </p>
          )}

          {savedMsg && (
            <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              {savedMsg}
            </p>
          )}

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className="rounded-xl bg-[var(--accent-solid)] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {saving ? "保存中..." : "保存偏好设置"}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
