import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { llmSettingsQueryOptions, queryKeys } from "@/lib/queryClient";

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

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { data: settings, error: loadError } = useQuery(llmSettingsQueryOptions());

  const [llmBaseUrl, setLlmBaseUrl] = useState("");
  const [llmApiKey, setLlmApiKey] = useState("");
  const [strongModel, setStrongModel] = useState("");
  const [fastModel, setFastModel] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!settings || initialized) return;
    setLlmBaseUrl(settings.llmBaseUrl);
    setStrongModel(settings.strongModel);
    setFastModel(settings.fastModel);
    setInitialized(true);
  }, [settings, initialized]);

  useEffect(() => {
    if (loadError) {
      setFeedback({
        type: "error",
        text: loadError instanceof Error ? loadError.message : "加载设置失败",
      });
    }
  }, [loadError]);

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
      queryClient.setQueryData(queryKeys.llmSettings, updated);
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
      queryClient.setQueryData(queryKeys.llmSettings, updated);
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-base-content">模型设置</h1>
            <p className="mt-1 text-sm text-base-content/70">
              配置任意 OpenAI 兼容大模型接口，保存后立即生效，无需重启服务。
            </p>
          </div>
          {settings && (
            <span
              className={`badge badge-soft gap-1.5 font-semibold ${
                settings.source === "demo" ? "badge-warning" : "badge-success"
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
      <section className="card mb-6 border border-base-300 bg-base-100 shadow-xs">
        <div className="card-body p-5">
          <p className="text-xs font-semibold text-base-content/70">
            一键填充常见服务商模板
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => {
                  setLlmBaseUrl(p.baseUrl);
                  setStrongModel(p.strongModel);
                  setFastModel(p.fastModel);
                }}
                className="btn btn-sm btn-outline border-base-300 hover:btn-primary"
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Form */}
      <form
        onSubmit={onSave}
        className="card border border-base-300 bg-base-100 shadow-xs"
      >
        <div className="card-body space-y-4 p-6">
          <fieldset className="fieldset">
            <label className="label text-sm font-medium text-base-content">
              API Base URL（OpenAI 兼容接口地址）
            </label>
            <input
              type="url"
              required
              value={llmBaseUrl}
              onChange={(e) => setLlmBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com/v1"
              className="input w-full"
            />
          </fieldset>

          <fieldset className="fieldset">
            <div className="mb-1 flex items-center justify-between">
              <label className="label text-sm font-medium text-base-content">
                API Key
              </label>
              {settings?.apiKeyMasked && (
                <span className="badge badge-success badge-soft badge-sm">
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
              className="input w-full"
            />
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <fieldset className="fieldset">
              <label className="label text-sm font-medium text-base-content">
                主教学模型（STRONG_MODEL）
              </label>
              <input
                type="text"
                required
                value={strongModel}
                onChange={(e) => setStrongModel(e.target.value)}
                placeholder="gpt-4o / deepseek-chat"
                className="input w-full"
              />
              <p className="mt-1 text-[11px] text-base-content/60">
                负责课程大纲设计、课堂互动教学与错因诊断
              </p>
            </fieldset>

            <fieldset className="fieldset">
              <label className="label text-sm font-medium text-base-content">
                辅助模型（FAST_MODEL）
              </label>
              <input
                type="text"
                required
                value={fastModel}
                onChange={(e) => setFastModel(e.target.value)}
                placeholder="gpt-4o-mini / deepseek-chat"
                className="input w-full"
              />
              <p className="mt-1 text-[11px] text-base-content/60">
                负责课前摸底、内容初审、章节拆细与习性总结
              </p>
            </fieldset>
          </div>

          {feedback && (
            <div
              role="alert"
              className={`alert alert-soft text-sm ${
                feedback.type === "success" ? "alert-success" : "alert-error"
              }`}
            >
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onTest}
                disabled={testing || saving}
                className="btn btn-outline border-base-300"
              >
                {testing && <span className="loading loading-spinner loading-xs" />}
                {testing ? "测试中..." : "测试模型连接"}
              </button>
              {settings?.source === "account" && (
                <button
                  type="button"
                  onClick={onClearKey}
                  disabled={saving || testing}
                  className="btn btn-error btn-outline"
                >
                  清除 Key
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={saving || testing}
              className="btn btn-primary"
            >
              {saving && <span className="loading loading-spinner loading-xs" />}
              {saving ? "保存中..." : "保存配置"}
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}
