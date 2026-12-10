"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AgeBand, LearnerProfileDto } from "@studyos/protocol";
import { api, getAccessToken, setActiveProfileId } from "@/lib/api";

const AVATARS = ["🎓", "🧑‍💻", "🧠", "🧭", "🚀", "🌟", "📚", "💼"];

const AGE_LABELS: Record<AgeBand, string> = {
  EARLY_CHILDHOOD: "成人学习者",
  CHILD: "成人学习者",
  TEEN: "青少年（初高中）",
  YOUNG_ADULT: "青年（大学 / 职场）",
  ADULT: "成人（职场 / 进阶）",
  SENIOR: "资深学习者",
};

export default function ProfilesPage() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<LearnerProfileDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("🎓");
  const [ageBand, setAgeBand] = useState<AgeBand>("YOUNG_ADULT");
  const [saving, setSaving] = useState(false);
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

  function openCreateForm() {
    setEditingProfileId(null);
    setName("");
    setAvatar("🎓");
    setAgeBand("YOUNG_ADULT");
    setError(null);
    setShowForm(true);
  }

  function openEditForm(profile: LearnerProfileDto) {
    setEditingProfileId(profile.id);
    setName(profile.name);
    setAvatar(profile.avatar);
    setAgeBand(
      profile.ageBand === "CHILD" || profile.ageBand === "EARLY_CHILDHOOD"
        ? "YOUNG_ADULT"
        : profile.ageBand
    );
    setError(null);
    setShowForm(true);
  }

  async function onSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("用户名不能为空");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      if (editingProfileId) {
        const updated = await api.updateProfile(editingProfileId, {
          name: trimmedName,
          avatar,
          ageBand,
        });
        setProfiles((prev) =>
          prev.map((p) => (p.id === updated.id ? updated : p))
        );
      } else {
        const created = await api.createProfile({
          name: trimmedName,
          avatar,
          ageBand,
        });
        setProfiles((prev) => [...prev, created]);
      }
      setName("");
      setEditingProfileId(null);
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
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
      <div className="mb-6">
        <Link
          href="/"
          className="text-sm text-slate-500 hover:text-slate-900"
        >
          ← 返回首页
        </Link>
      </div>

      <div className="text-center">
        <p className="text-sm font-medium text-blue-600">StudyOS 学习空间</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-900">
          选择学习档案
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          每个档案拥有独立的学习进度、知识图谱与 AI 习性画像
        </p>
      </div>

      <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {profiles.map((profile) => (
          <div
            key={profile.id}
            onClick={() => selectProfile(profile.id)}
            className="group flex cursor-pointer flex-col items-center rounded-2xl border border-slate-200 bg-white p-6 text-center transition hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md"
          >
            <span className="text-5xl">{profile.avatar}</span>
            <span className="mt-4 text-base font-semibold text-slate-900">
              {profile.name}
            </span>
            <span className="mt-1 text-xs text-slate-500">
              {AGE_LABELS[profile.ageBand]}
            </span>
            <div
              className="mt-3 flex items-center gap-3 text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => openEditForm(profile)}
                className="text-blue-600 underline hover:text-blue-800"
              >
                修改信息
              </button>
              <Link
                href={`/reports/${profile.id}`}
                className="text-slate-500 underline hover:text-blue-600"
              >
                学习报告
              </Link>
            </div>
          </div>
        ))}

        <button
          type="button"
          onClick={openCreateForm}
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-slate-500 transition hover:border-blue-400 hover:text-blue-600"
        >
          <span className="text-4xl">＋</span>
          <span className="mt-3 text-sm font-medium">添加学习者</span>
        </button>
      </div>

      {showForm && (
        <div className="mx-auto mt-8 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            {editingProfileId ? "修改学习者信息" : "新建学习者档案"}
          </h2>
          <form onSubmit={onSubmitForm} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                用户名 / 昵称
              </label>
              <input
                type="text"
                required
                maxLength={24}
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
                <option value="YOUNG_ADULT">青年（大学 / 职场）</option>
                <option value="ADULT">成人（职场 / 进阶）</option>
                <option value="TEEN">青少年（初高中）</option>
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
                onClick={() => {
                  setShowForm(false);
                  setEditingProfileId(null);
                }}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? "保存中..." : editingProfileId ? "保存修改" : "保存档案"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
