"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type {
  FeedbackStyle,
  LearnerHabitProfileDto,
  PacePreference,
  TeachingStrategy,
} from "@studyos/protocol";
import { api } from "@/lib/api";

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

export default function HabitsPage() {
  const [habit, setHabit] = useState<LearnerHabitProfileDto | null>(null);
  const [interests, setInterests] = useState<string[]>([]);
  const [newInterest, setNewInterest] = useState("");
  const [strategies, setStrategies] = useState<TeachingStrategy[]>([]);
  const [pace, setPace] = useState<PacePreference>("BALANCED");
  const [feedback, setFeedback] = useState<FeedbackStyle>("ENCOURAGING");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const data = await api.getHabits();
      setHabit(data);
      setInterests(data.interestAnchors);
      setStrategies(
        data.preferredStrategies.filter((s): s is TeachingStrategy =>
          EDITABLE_STRATEGIES.includes(s as TeachingStrategy)
        )
      );
      setPace(data.pacePreference);
      setFeedback(data.feedbackStyle);
    }
    void load();
  }, []);

  function addInterest() {
    const val = newInterest.trim();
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
    try {
      const updated = await api.updateHabits({
        interestAnchors: interests,
        preferredStrategies: strategies,
        pacePreference: pace,
        feedbackStyle: feedback,
      });
      setHabit(updated);
      setSavedMsg("已保存并锁定！下次开课时 AI 导师会自动按你的习性加速教学。");
    } finally {
      setSaving(false);
    }
  }

  if (!habit) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        正在加载学习习性画像...
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <Link href="/" className="text-xs text-slate-500 hover:text-slate-900">
            ← 返回工作台
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">
            AI 眼中的学习画像
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            每次微课堂结算后自动增量沉淀，你也可以手动微调并锁定偏好。
          </p>
        </div>
      </div>

      <div className="space-y-6">
        <section className="rounded-2xl border border-blue-200 bg-blue-50/50 p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
            AI 总结
          </p>
          <p className="mt-2 text-base leading-relaxed text-slate-900">
            {habit.summaryForUser}
          </p>
          {habit.commonPitfalls.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {habit.commonPitfalls.map((p) => (
                <span
                  key={p}
                  className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800"
                >
                  常见卡点：{p}
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            个人兴趣类比锚点（打比方时优先使用，最多 8 个）
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            例如：儿童可填「恐龙、乐高、奥特曼」，青年可填「篮球、游戏、咖啡店、投资」。
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {interests.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => setInterests((prev) => prev.filter((x) => x !== tag))}
                  className="text-emerald-600 hover:text-emerald-950"
                >
                  ×
                </button>
              </span>
            ))}
          </div>

          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={newInterest}
              onChange={(e) => setNewInterest(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addInterest();
                }
              }}
              placeholder="输入兴趣标签后回车"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={addInterest}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50"
            >
              添加
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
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
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300"
                  }`}
                >
                  {STRATEGY_NAMES[s]}
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                讲解节奏与篇幅偏好
              </label>
              <select
                value={pace}
                onChange={(e) => setPace(e.target.value as PacePreference)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="CONCISE">精炼快节奏（小步快跑）</option>
                <option value="BALANCED">均衡适中</option>
                <option value="DETAILED">详尽透彻（讲透细节）</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                导师反馈语气
              </label>
              <select
                value={feedback}
                onChange={(e) => setFeedback(e.target.value as FeedbackStyle)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ENCOURAGING">温和鼓励型</option>
                <option value="DIRECT">直击痛点型（直接指错）</option>
                <option value="PLAYFUL">活泼趣味型（适合儿童）</option>
              </select>
            </div>
          </div>

          {savedMsg && (
            <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              {savedMsg}
            </p>
          )}

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "保存中..." : "保存偏好设置"}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
