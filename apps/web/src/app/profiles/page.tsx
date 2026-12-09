"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AgeBand, LearnerProfileDto } from "@studyos/protocol";
import { api, getAccessToken, setActiveProfileId } from "@/lib/api";

const AVATARS = ["🎓", "🧑‍💻", "🧒", "👧", "🦁", "🚀", "🌟", "📚"];

const AGE_LABELS: Record<AgeBand, string> = {
  EARLY_CHILDHOOD: "幼童（3–6 岁）",
  CHILD: "小学（7–12 岁）",
  TEEN: "初高中（13–17 岁）",
  YOUNG_ADULT: "青年（18–30 岁）",
  ADULT: "成人（31–60 岁）",
  SENIOR: "老年（60+ 岁）",
};

export default function ProfilesPage() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<LearnerProfileDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("🧒");
  const [ageBand, setAgeBand] = useState<AgeBand>("CHILD");
  const [error, setError] = useState<string | null>(null);

  async function loadProfiles() {
    if (!getAccessToken()) {
      router.replace("/login");
      return;
    }
    try {
      const list = await api.listProfiles();
      setProfiles(list);
    } catch {
      router.replace("/login");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProfiles();
  }, []);

  function selectProfile(profileId: string) {
    setActiveProfileId(profileId);
    router.push("/");
  }

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const created = await api.createProfile({ name, avatar, ageBand });
      setProfiles((prev) => [...prev, created]);
      setName("");
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建失败");
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        正在加载学习者档案...
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-12">
      <div className="text-center">
        <p className="text-sm font-medium text-blue-600">StudyOS 家庭学习空间</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-900">
          今天是谁在学习？
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          每位学习者拥有独立的学习图谱、掌握度与 AI 习性画像
        </p>
      </div>

      <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {profiles.map((profile) => (
          <button
            key={profile.id}
            onClick={() => selectProfile(profile.id)}
            className={`group flex flex-col items-center rounded-2xl border p-6 text-center transition hover:-translate-y-0.5 hover:shadow-md ${
              profile.uiTheme === "CHILD"
                ? "border-amber-200 bg-amber-50/70 hover:border-amber-400"
                : "border-slate-200 bg-white hover:border-blue-400"
            }`}
          >
            <span className="text-5xl">{profile.avatar}</span>
            <span className="mt-4 text-base font-semibold text-slate-900">
              {profile.name}
            </span>
            <span className="mt-1 text-xs text-slate-500">
              {AGE_LABELS[profile.ageBand]}
            </span>
            <span
              className={`mt-3 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                profile.uiTheme === "CHILD"
                  ? "bg-orange-100 text-orange-700"
                  : "bg-blue-50 text-blue-700"
              }`}
            >
              {profile.uiTheme === "CHILD" ? "小学闯关主题" : "青年专业主题"}
            </span>
            <Link
              href={`/reports/${profile.id}`}
              onClick={(e) => e.stopPropagation()}
              className="mt-3 text-xs text-slate-500 underline hover:text-blue-600"
            >
              查看家长/学习报告
            </Link>
          </button>
        ))}

        <button
          onClick={() => setShowForm(true)}
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-slate-500 transition hover:border-blue-400 hover:text-blue-600"
        >
          <span className="text-4xl">＋</span>
          <span className="mt-3 text-sm font-medium">添加学习者</span>
        </button>
      </div>

      {showForm && (
        <div className="mx-auto mt-8 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            新建学习者档案
          </h2>
          <form onSubmit={onCreate} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                昵称
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：小明 / 我自己"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                头像
              </label>
              <div className="flex flex-wrap gap-2">
                {AVATARS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setAvatar(item)}
                    className={`rounded-lg border px-3 py-1.5 text-xl ${
                      avatar === item
                        ? "border-blue-500 bg-blue-50"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                年龄段
              </label>
              <select
                value={ageBand}
                onChange={(e) => setAgeBand(e.target.value as AgeBand)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="CHILD">小学（7–12 岁 · 自动启用小学主题）</option>
                <option value="TEEN">初高中（13–17 岁 · 青年主题）</option>
                <option value="YOUNG_ADULT">青年（18–30 岁 · 青年主题）</option>
              </select>
            </div>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                保存档案
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
