import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api, saveAuthSession } from "@/lib/api";
import { ThemePicker } from "@/components/theme/ThemeToggle";

export function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.login({ email, password });
      queryClient.clear();
      saveAuthSession(res);
      await navigate({ to: res.profiles.length > 1 ? "/profiles" : "/" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-8">
      <div className="mb-4 flex justify-end">
        <ThemePicker />
      </div>
      <div className="card border border-base-300 bg-base-100 shadow-sm">
        <div className="card-body p-8">
          <div className="mb-4">
            <p className="text-sm font-semibold text-primary">StudyOS</p>
            <h1 className="mt-1 text-2xl font-semibold text-base-content">
              登录你的学习空间
            </h1>
            <p className="mt-1 text-sm text-base-content/70">
              自适应 AI 私人导师 · 交互式学习图谱
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <fieldset className="fieldset">
              <label className="label text-sm font-medium text-base-content">
                邮箱
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input w-full"
              />
            </fieldset>

            <fieldset className="fieldset">
              <label className="label text-sm font-medium text-base-content">
                密码
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="输入登录密码"
                className="input w-full"
              />
            </fieldset>

            {error && (
              <div role="alert" className="alert alert-error alert-soft text-sm">
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary w-full"
            >
              {loading && <span className="loading loading-spinner loading-xs" />}
              {loading ? "登录中..." : "登录"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-base-content/70">
            还没有账号？{" "}
            <Link to="/register" className="link link-primary font-medium">
              立即注册
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
