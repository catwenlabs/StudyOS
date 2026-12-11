"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { LlmSettingsDto } from "@studyos/protocol";
import { api } from "@/lib/api";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

const PRESETS = [
  {
    name: "智谱 GLM Coding Plan",
    baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4",
    strongModel: "glm-5.3",
    fastModel: "glm-5.3",
  },
  {
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    strongModel: "deepseek-chat",
    fastModel: "deepseek-chat",
  },
  {
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    strongModel: "gpt-4o",
    fastModel: "gpt-4o-mini",
  },
  {
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    strongModel: "anthropic/claude-3.5-sonnet",
    fastModel: "google/gemini-2.0-flash-001",
  },
  {
    name: "硅基流动",
    baseUrl: "https://api.siliconflow.cn/v1",
    strongModel: "deepseek-ai/DeepSeek-V3",
    fastModel: "Qwen/Qwen2.5-7B-Instruct",
  },
  {
    name: "阿里百炼",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    strongModel: "qwen-max",
    fastModel: "qwen-turbo",
  },
];

export default function SettingsPage() {
  const [settings, setSettings] = useState<LlmSettingsDto | null>(null);
  const [llmBaseUrl, setLlmBaseUrl] = useState("");
  const [llmApiKey, setLlmApiKey] = useState("");
  const [strongModel, setStrongModel] = useState("");
  const [fastModel, setFastModel] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    api
      .getLlmSettings()
      .then((res) => {
        setSettings(res);
        setLlmBaseUrl(res.llmBaseUrl);
        setStrongModel(res.strongModel);
        setFastModel(res.fastModel);
      })
      .catch((err) => {
        setFeedback({
          type: "error",
          text: err instanceof Error ? err.message : "加载设置失败",
        });
      });
  }, []);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await api.updateLlmSettings({
        llmBaseUrl: llmBaseUrl.trim(),
        llmApiKey: llmApiKey.trim() || undefined,
        strongModel: strongModel.trim(),
        fastModel: fastModel.trim(),
      });
      setSettings(updated);
      setLlmApiKey("");
      setFeedback({
        type: "success",
        text: "模型配置已保存并立即生效！无需重启服务。",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "保存配置失败",
      });
    } finally {
      setSaving(false);
    }
  }

  async function onClearKey() {
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await api.updateLlmSettings({ clearApiKey: true });
      setSettings(updated);
      setLlmApiKey("");
      setFeedback({
        type: "success",
        text: "已清除账号自定义 API Key。",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "清除失败",
      });
    } finally {
      setSaving(false);
    }
  }

  async function onTest() {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await api.testLlmConnection({
        llmBaseUrl: llmBaseUrl.trim() || undefined,
        llmApiKey: llmApiKey.trim() || undefined,
        fastModel: fastModel.trim() || undefined,
      });
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.ok
          ? `${res.message}（模型：${res.model}，耗时 ${res.latencyMs}ms）`
          : `测试失败：${res.message}`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "测试连接失败",
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-6">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            ← 返回首页
          </Link>
          <ThemeToggle />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-[var(--text-primary)]">模型设置</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              配置任意 OpenAI 兼容大模型接口，保存后立即生效，无需重启服务。
            </p>
          </div>
          {settings && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                settings.source === "demo"
                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              }`}
            >
              {settings.source === "account"
                ? "● 已接入真实模型（账号配置）"
                : settings.source === "env"
                  ? "● 已接入真实模型（服务端配置）"
                  : "● 当前为本地演示模式"}
            </span>
          )}
        </div>
      </div>

      {/* Quick Presets */}
      <section className="mb-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-xs">
        <p className="text-xs font-semibold text-[var(--text-secondary)]">
          一键填充常见服务商模板
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => {
                setLlmBaseUrl(p.baseUrl);
                setStrongModel(p.strongModel);
                setFastModel(p.fastModel);
              }}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
            >
              {p.name}
            </button>
          ))}
        </div>
      </section>

      {/* Form */}
      <form
        onSubmit={onSave}
        className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-xs"
      >
        <div>
          <label className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]">
            API Base URL（OpenAI 兼容接口地址）
          </label>
          <input
            type="url"
            required
            value={llmBaseUrl}
            onChange={(e) => setLlmBaseUrl(e.target.value)}
            placeholder="https://api.deepseek.com/v1"
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-sm font-medium text-[var(--text-primary)]">
              API Key
            </label>
            {settings?.apiKeyMasked && (
              <span className="text-xs text-emerald-700 dark:text-emerald-400">
                已保存：{settings.apiKeyMasked}
              </span>
            )}
          </div>
          <input
            type="password"
            value={llmApiKey}
            onChange={(e) => setLlmApiKey(e.target.value)}
            placeholder={
              settings?.hasApiKey
                ? "留空则保持当前 Key 不变；输入新 Key 将覆盖"
                : "sk-..."
            }
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]">
              主教学模型（STRONG_MODEL）
            </label>
            <input
              type="text"
              required
              value={strongModel}
              onChange={(e) => setStrongModel(e.target.value)}
              placeholder="gpt-4o / deepseek-chat"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              负责课堂互动教学、追问与错因诊断
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]">
              辅助模型（FAST_MODEL）
            </label>
            <input
              type="text"
              required
              value={fastModel}
              onChange={(e) => setFastModel(e.target.value)}
              placeholder="gpt-4o-mini / deepseek-chat"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              负责课程大纲设计、拆细与课后习性总结
            </p>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-4 py-3 text-sm ${
              feedback.type === "success"
                ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                : "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onTest}
              disabled={testing || saving}
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-page)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            >
              {testing ? "测试中..." : "测试模型连接"}
            </button>
            {settings?.source === "account" && (
              <button
                type="button"
                onClick={onClearKey}
                disabled={saving || testing}
                className="rounded-xl border border-red-200 bg-[var(--bg-card)] px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-red-900/70 dark:text-red-400 dark:hover:bg-red-950/50"
              >
                清除 Key
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={saving || testing}
            className="rounded-xl bg-[var(--accent-solid)] px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {saving ? "保存中..." : "保存配置"}
          </button>
        </div>
      </form>
    </main>
  );
}
