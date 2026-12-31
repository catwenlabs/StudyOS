import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AgeBand, LearnerProfileDto } from "@studyos/protocol";
import { api, setActiveProfileId } from "@/lib/api";
import { profilesQueryOptions, queryKeys } from "@/lib/queryClient";

const AVATARS = ["🎓", "🧑‍💻", "🧠", "🧭", "🚀", "🌟", "📚", "💼"];

const IDENTITY_PRESETS = [
  "软件工程师",
  "产品经理",
  "设计师",
  "运营 / 市场",
  "高校学生",
  "创业者 / 管理者",
];

const AGE_LABELS: Record<AgeBand, string> = {
  EARLY_CHILDHOOD: "成人学习者",
  CHILD: "成人学习者",
  TEEN: "青少年（初高中）",
  YOUNG_ADULT: "青年（大学 / 职场）",
  ADULT: "成人（职场 / 进阶）",
  SENIOR: "资深学习者",
};

export function ProfilesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: profiles = [], isPending } = useQuery(profilesQueryOptions());

  const [showForm, setShowForm] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("🎓");
  const [ageBand, setAgeBand] = useState<AgeBand>("YOUNG_ADULT");
  const [identity, setIdentity] = useState("");
  const [backgroundBio, setBackgroundBio] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function selectProfile(profileId: string) {
    setActiveProfileId(profileId);
    queryClient.clear();
    void navigate({ to: "/" });
  }

  function openCreateForm() {
    setEditingProfileId(null);
    setName("");
    setAvatar("🎓");
    setAgeBand("YOUNG_ADULT");
    setIdentity("");
    setBackgroundBio("");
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
    setIdentity(profile.identity ?? "");
    setBackgroundBio(profile.backgroundBio ?? "");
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
          identity: identity.trim() || null,
          backgroundBio: backgroundBio.trim() || null,
        });
        queryClient.setQueryData<LearnerProfileDto[]>(queryKeys.profiles, (prev) =>
          (prev ?? []).map((p) => (p.id === updated.id ? updated : p))
        );
      } else {
        const created = await api.createProfile({
          name: trimmedName,
          avatar,
          ageBand,
          identity: identity.trim() || null,
          backgroundBio: backgroundBio.trim() || null,
        });
        queryClient.setQueryData<LearnerProfileDto[]>(queryKeys.profiles, (prev) => [
          ...(prev ?? []),
          created,
        ]);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      setName("");
      setIdentity("");
      setBackgroundBio("");
      setEditingProfileId(null);
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (isPending && profiles.length === 0) {
    return (
      <main className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center gap-2 text-sm text-base-content/70">
        <span className="loading loading-spinner loading-sm text-primary" />
        <span>正在加载学习者档案...</span>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-4xl flex-col justify-center px-6 py-10">
      <div className="text-center">
        <p className="text-sm font-semibold text-primary">StudyOS 学习空间</p>
        <h1 className="mt-2 text-3xl font-semibold text-base-content">
          选择学习档案
        </h1>
        <p className="mt-2 text-sm text-base-content/70">
          每个档案拥有独立的学习进度、知识图谱与 AI 习性画像
        </p>
      </div>

      <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {profiles.map((profile) => (
          <div
            key={profile.id}
            onClick={() => selectProfile(profile.id)}
            className="card group cursor-pointer border border-base-300 bg-base-100 text-center transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md"
          >
            <div className="card-body items-center p-6">
              <span className="text-5xl">{profile.avatar}</span>
              <span className="mt-3 text-base font-semibold text-base-content">
                {profile.name}
              </span>
              <span className="text-xs text-base-content/70">
                {AGE_LABELS[profile.ageBand]}
              </span>
              {profile.identity && (
                <span className="badge badge-primary badge-soft badge-sm mt-1">
                  {profile.identity}
                </span>
              )}
              <div
                className="mt-3 flex items-center gap-3 text-xs"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => openEditForm(profile)}
                  className="link link-primary"
                >
                  修改信息
                </button>
                <Link
                  to="/reports/$profileId"
                  params={{ profileId: profile.id }}
                  className="link link-hover text-base-content/70"
                >
                  学习报告
                </Link>
              </div>
            </div>
          </div>
        ))}

        <button
          type="button"
          onClick={openCreateForm}
          className="card flex flex-col items-center justify-center border border-dashed border-base-content/25 bg-base-100/60 p-6 text-base-content/70 transition hover:border-primary hover:bg-base-100 hover:text-primary"
        >
          <span className="text-4xl">＋</span>
          <span className="mt-3 text-sm font-medium">添加学习者</span>
        </button>
      </div>

      {showForm && (
        <div className="card mx-auto mt-8 w-full max-w-md border border-base-300 bg-base-100 shadow-sm">
          <div className="card-body p-6">
            <h2 className="card-title text-lg text-base-content">
              {editingProfileId ? "修改学习者信息" : "新建学习者档案"}
            </h2>
            <form onSubmit={onSubmitForm} className="mt-2 space-y-4">
              <fieldset className="fieldset">
                <label className="label text-sm font-medium text-base-content">
                  用户名 / 昵称
                </label>
                <input
                  type="text"
                  required
                  maxLength={24}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：小明 / 我自己"
                  className="input w-full"
                />
              </fieldset>

              <fieldset className="fieldset">
                <label className="label text-sm font-medium text-base-content">
                  头像
                </label>
                <div className="flex flex-wrap gap-2">
                  {AVATARS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setAvatar(item)}
                      className={`btn btn-sm text-xl ${
                        avatar === item
                          ? "btn-primary btn-soft border-primary"
                          : "btn-ghost border border-base-300"
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="fieldset">
                <label className="label text-sm font-medium text-base-content">
                  年龄段
                </label>
                <select
                  value={ageBand}
                  onChange={(e) => setAgeBand(e.target.value as AgeBand)}
                  className="select w-full"
                >
                  <option value="YOUNG_ADULT">青年（大学 / 职场）</option>
                  <option value="ADULT">成人（职场 / 进阶）</option>
                  <option value="TEEN">青少年（初高中）</option>
                </select>
              </fieldset>

              <fieldset className="fieldset">
                <label className="label text-sm font-medium text-base-content">
                  身份 / 职业或专业（选填）
                </label>
                <p className="mb-2 text-xs text-base-content/70">
                  填写后，AI 导师举例子时会优先贴近你的工作或学习场景
                </p>
                <div className="mb-2 flex flex-wrap gap-1.5">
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
                <input
                  type="text"
                  maxLength={60}
                  value={identity}
                  onChange={(e) => setIdentity(e.target.value)}
                  placeholder="例如：后端开发 / 大三金融专业 / 咖啡店老板"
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
                  placeholder="例如：平时做 B 端 SaaS，喜欢看真实商业案例"
                  className="input w-full"
                />
              </fieldset>

              {error && (
                <div role="alert" className="alert alert-error alert-soft text-sm">
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setEditingProfileId(null);
                  }}
                  className="btn btn-ghost"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn btn-primary"
                >
                  {saving && <span className="loading loading-spinner loading-xs" />}
                  {saving ? "保存中..." : editingProfileId ? "保存修改" : "保存档案"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
