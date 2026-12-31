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
        <h1 className="text-2xl font-semibold text-base-content">
          AI 眼中的学习画像
        </h1>
        <p className="mt-1 text-sm text-base-content/70">
          每次微课堂结算后自动增量沉淀，你也可以手动微调并锁定偏好。
        </p>
      </div>

      <div className="space-y-6">
        <section className="card border border-info/30 bg-info/10">
          <div className="card-body p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-info">
              AI 总结
            </p>
            <p className="mt-1 text-base leading-relaxed text-base-content">
              {habit.summaryForUser}
            </p>
            {habit.commonPitfalls.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {habit.commonPitfalls.map((p) => (
                  <span
                    key={p}
                    className="badge badge-warning badge-soft font-medium"
                  >
                    常见卡点：{p}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="card border border-base-300 bg-base-100 shadow-xs">
          <div className="card-body p-6">
            <h2 className="text-base font-semibold text-base-content">
              个人身份与背景（让课程案例贴近你的日常）
            </h2>
            <p className="mt-1 text-xs text-base-content/70">
              留空也没关系；如果未填写，AI 会在首次建课摸底时顺手向你了解。
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              {IDENTITY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setIdentity(preset)}
                  className={`btn btn-xs rounded-full ${
                    identity === preset
                      ? "btn-primary btn-soft"
                      : "btn-ghost border border-base-300"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <fieldset className="fieldset">
                <label className="label text-sm font-medium text-base-content">
                  身份 / 职业或专业
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={identity}
                  onChange={(e) => setIdentity(e.target.value)}
                  placeholder="例如：前端工程师 / 大三金融专业 / 咖啡店主"
                  className="input w-full"
                />
              </fieldset>

              <fieldset className="fieldset">
                <label className="label text-sm font-medium text-base-content">
                  一句话背景补充（选填）
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={backgroundBio}
                  onChange={(e) => setBackgroundBio(e.target.value)}
                  placeholder="例如：平时做 B 端 SaaS，数学基础一般"
                  className="input w-full"
                />
              </fieldset>
            </div>
          </div>
        </section>

        <section className="card border border-base-300 bg-base-100 shadow-xs">
          <div className="card-body p-6">
            <h2 className="text-base font-semibold text-base-content">
              个人兴趣类比锚点（打比方时优先使用，最多 8 个）
            </h2>
            <p className="mt-1 text-xs text-base-content/70">
              例如：篮球、游戏、咖啡店、软件架构、投资等（AI 打比方时会优先用你熟悉的领域）。
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              {interests.map((tag) => (
                <span
                  key={tag}
                  className="badge badge-success badge-soft gap-1.5 font-medium"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => setInterests((prev) => prev.filter((x) => x !== tag))}
                    className="opacity-70 hover:opacity-100"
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
                className="input flex-1"
              />
              <button
                type="button"
                onClick={addInterest}
                className="btn btn-outline border-base-300"
              >
                添加
              </button>
            </div>
          </div>
        </section>

        <section className="card border border-base-300 bg-base-100 shadow-xs">
          <div className="card-body p-6">
            <h2 className="text-base font-semibold text-base-content">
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
                    className={`btn btn-sm rounded-full ${
                      active
                        ? "btn-primary"
                        : "btn-ghost border border-base-300"
                    }`}
                  >
                    {STRATEGY_NAMES[s]}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <fieldset className="fieldset">
                <label className="label text-sm font-medium text-base-content">
                  讲解节奏与篇幅偏好
                </label>
                <select
                  value={pace}
                  onChange={(e) => setPace(e.target.value as PacePreference)}
                  className="select w-full"
                >
                  <option value="CONCISE">精炼快节奏（小步快跑）</option>
                  <option value="BALANCED">均衡适中</option>
                  <option value="DETAILED">详尽透彻（讲透细节）</option>
                </select>
              </fieldset>

              <fieldset className="fieldset">
                <label className="label text-sm font-medium text-base-content">
                  导师反馈语气
                </label>
                <select
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value as FeedbackStyle)}
                  className="select w-full"
                >
                  <option value="ENCOURAGING">温和鼓励型</option>
                  <option value="DIRECT">直击痛点型（直接指错）</option>
                  <option value="PLAYFUL">轻松幽默型</option>
                </select>
              </fieldset>
            </div>

            {errorMsg && (
              <div role="alert" className="alert alert-error alert-soft mt-4 text-xs">
                <span>{errorMsg}</span>
              </div>
            )}

            {savedMsg && (
              <div role="alert" className="alert alert-success alert-soft mt-4 text-xs">
                <span>{savedMsg}</span>
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={onSave}
                disabled={saving}
                className="btn btn-primary"
              >
                {saving && <span className="loading loading-spinner loading-xs" />}
                {saving ? "保存中..." : "保存偏好设置"}
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
