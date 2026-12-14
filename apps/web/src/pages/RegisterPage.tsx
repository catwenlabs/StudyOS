import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { AgeBand } from "@studyos/protocol";
import { api, saveAuthSession } from "@/lib/api";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

const AGE_BAND_OPTIONS: Array<{ value: AgeBand; label: string }> = [
  { value: "YOUNG_ADULT", label: "青年（大学 / 职场）" },
  { value: "ADULT", label: "成人（职场 / 进阶）" },
  { value: "TEEN", label: "青少年（初高中）" },
];

export function RegisterPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [defaultProfileName, setDefaultProfileName] = useState("我自己");
  const [defaultAgeBand, setDefaultAgeBand] = useState<AgeBand>("YOUNG_ADULT");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.register({
        email,
        password,
        inviteCode: inviteCode.trim() || undefined,
        defaultProfileName: defaultProfileName.trim() || "默认学习者",
        defaultAgeBand,
      });
      queryClient.clear();
      saveAuthSession(res);
      await navigate({ to: "/" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "注册失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-10">
      <div className="mb-4 flex justify-end">
        <ThemeToggle />
      </div>
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 shadow-sm">
        <div className="mb-6">
          <p className="text-sm font-medium text-[var(--accent)]">StudyOS</p>
          <h1 className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">
            创建主账号
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            创建你的专属 AI 私人导师学习空间
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-[var(--text-primary)]">
              邮箱
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[var(--text-primary)]">
              密码（至少 8 位）
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="设置密码"
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-[var(--text-primary)]">
                默认学习者昵称
              </label>
              <input
                type="text"
                required
                value={defaultProfileName}
                onChange={(e) => setDefaultProfileName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-[var(--text-primary)]">
                年龄段
              </label>
              <select
                value={defaultAgeBand}
                onChange={(e) => setDefaultAgeBand(e.target.value as AgeBand)}
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)]"
              >
                {AGE_BAND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[var(--text-primary)]">
              内测邀请码（如服务端已开启）
            </label>
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="可选"
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)]"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "创建中..." : "创建并进入 StudyOS"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
          已有账号？{" "}
          <Link to="/login" className="font-medium text-[var(--accent)] hover:underline">
            直接登录
          </Link>
        </p>
      </div>
    </main>
  );
}
