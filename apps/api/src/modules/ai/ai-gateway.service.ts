import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import OpenAI from "openai";
import type {
  LlmSettingsDto,
  UpdateLlmSettingsRequest,
} from "@studyos/protocol";
import { PrismaService } from "../../prisma/prisma.service";
import {
  AiOutputReviewerService,
  type ReviewContext,
} from "./ai-output-reviewer.service";

export type ModelTier = "strong" | "fast";

function isPlaceholderKey(key?: string | null): boolean {
  if (!key) return true;
  const trimmed = key.trim();
  return !trimmed || trimmed === "sk-your-api-key" || trimmed === "missing-api-key";
}

function maskApiKey(key?: string | null): string | null {
  if (isPlaceholderKey(key)) return null;
  const trimmed = key!.trim();
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 5)}••••${trimmed.slice(-4)}`;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

@Injectable()
export class AiGatewayService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly reviewer: AiOutputReviewerService
  ) {}

  private async resolveEffectiveConfig(accountId: string) {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
      select: {
        llmBaseUrl: true,
        llmApiKey: true,
        strongModel: true,
        fastModel: true,
      },
    });

    const envBaseUrl = this.config.get<string>(
      "LLM_BASE_URL",
      "https://api.openai.com/v1"
    );
    const envApiKey = this.config.get<string>("LLM_API_KEY", "");
    const envStrong = this.config.get<string>("STRONG_MODEL", "gpt-4o");
    const envFast = this.config.get<string>("FAST_MODEL", "gpt-4o-mini");

    const hasAccountKey = !isPlaceholderKey(account?.llmApiKey);
    const hasEnvKey = !isPlaceholderKey(envApiKey);

    const apiKey = hasAccountKey
      ? account!.llmApiKey!.trim()
      : hasEnvKey
        ? envApiKey.trim()
        : "";

    const baseUrl =
      account?.llmBaseUrl?.trim() || envBaseUrl;
    const strongModel =
      account?.strongModel?.trim() || envStrong;
    const fastModel =
      account?.fastModel?.trim() || envFast;

    const source: "account" | "env" | "demo" = hasAccountKey
      ? "account"
      : hasEnvKey
        ? "env"
        : "demo";

    return { baseUrl, apiKey, strongModel, fastModel, source };
  }

  async getAccountSettings(accountId: string): Promise<LlmSettingsDto> {
    const eff = await this.resolveEffectiveConfig(accountId);
    return {
      llmBaseUrl: eff.baseUrl,
      hasApiKey: Boolean(eff.apiKey),
      apiKeyMasked: maskApiKey(eff.apiKey),
      strongModel: eff.strongModel,
      fastModel: eff.fastModel,
      source: eff.source,
    };
  }

  async updateAccountSettings(
    accountId: string,
    input: UpdateLlmSettingsRequest
  ): Promise<LlmSettingsDto> {
    const data: {
      llmBaseUrl?: string | null;
      llmApiKey?: string | null;
      strongModel?: string | null;
      fastModel?: string | null;
    } = {};

    if (input.llmBaseUrl !== undefined) {
      data.llmBaseUrl = input.llmBaseUrl.trim() || null;
    }
    if (input.clearApiKey) {
      data.llmApiKey = null;
    } else if (input.llmApiKey && input.llmApiKey.trim()) {
      data.llmApiKey = input.llmApiKey.trim();
    }
    if (input.strongModel !== undefined) {
      data.strongModel = input.strongModel.trim() || null;
    }
    if (input.fastModel !== undefined) {
      data.fastModel = input.fastModel.trim() || null;
    }

    await this.prisma.account.update({
      where: { id: accountId },
      data,
    });

    return this.getAccountSettings(accountId);
  }

  async testConnection(
    accountId: string,
    overrides?: {
      llmBaseUrl?: string;
      llmApiKey?: string;
      fastModel?: string;
    }
  ): Promise<{
    ok: boolean;
    model: string;
    latencyMs: number;
    message: string;
  }> {
    const eff = await this.resolveEffectiveConfig(accountId);
    const baseUrl = overrides?.llmBaseUrl?.trim() || eff.baseUrl;
    const apiKey = overrides?.llmApiKey?.trim() || eff.apiKey;
    const model = overrides?.fastModel?.trim() || eff.fastModel;

    if (isPlaceholderKey(apiKey)) {
      return {
        ok: false,
        model,
        latencyMs: 0,
        message: "尚未配置有效的 API Key，当前处于本地演示模式。",
      };
    }

    const isGlmProvider =
      /bigmodel\.cn|z\.ai/i.test(baseUrl) || /^glm-/i.test(model);

    const start = Date.now();
    try {
      const client = new OpenAI({
        baseURL: baseUrl,
        apiKey,
      });
      const testPayload: Record<string, unknown> = {
        model,
        max_tokens: 64,
        messages: [{ role: "user", content: "回复 OK" }],
        ...(isGlmProvider ? { thinking: { type: "disabled" } } : {}),
      };
      const res = await client.chat.completions.create(
        testPayload as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming
      );
      const reply = res.choices[0]?.message?.content?.trim() || "OK";
      return {
        ok: true,
        model: res.model || model,
        latencyMs: Date.now() - start,
        message: `连接成功！模型回复：${reply}`,
      };
    } catch (err) {
      return {
        ok: false,
        model,
        latencyMs: Date.now() - start,
        message:
          err instanceof Error ? err.message : "连接模型接口失败，请检查地址与 Key",
      };
    }
  }

  async chatJson<T>(input: {
    accountId: string;
    tier: ModelTier;
    systemPrompt: string;
    userPrompt: string;
    temperature?: number;
    fastInteractive?: boolean;
    skipQuota?: boolean;
    timeoutMs?: number;
    review?: ReviewContext;
  }): Promise<{ data: T; raw: string }> {
    const eff = await this.resolveEffectiveConfig(input.accountId);
    if (!eff.apiKey) {
      throw new Error("DEMO_MODE_NO_API_KEY");
    }

    if (!input.skipQuota) {
      await this.assertAndReserveQuota(input.accountId);
    }

    const model = input.tier === "strong" ? eff.strongModel : eff.fastModel;
    const client = new OpenAI({
      baseURL: eff.baseUrl,
      apiKey: eff.apiKey,
    });

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: "system", content: input.systemPrompt },
      { role: "user", content: input.userPrompt },
    ];

    const isGlmProvider =
      /bigmodel\.cn|z\.ai/i.test(eff.baseUrl) || /^glm-/i.test(model);
    const disableThinking = Boolean(input.fastInteractive && isGlmProvider);

    const basePayload: Record<string, unknown> = {
      model,
      temperature: input.temperature ?? 0.4,
      response_format: { type: "json_object" },
      messages,
      ...(disableThinking ? { thinking: { type: "disabled" } } : {}),
    };

    const requestOptions = input.timeoutMs
      ? { timeout: input.timeoutMs }
      : undefined;

    let completion: OpenAI.Chat.Completions.ChatCompletion;
    try {
      completion = await client.chat.completions.create(
        basePayload as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
        requestOptions
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (/response_format|json_object|thinking|unsupported/i.test(msg)) {
        completion = await client.chat.completions.create(
          {
            model,
            temperature: input.temperature ?? 0.4,
            messages,
          },
          requestOptions
        );
      } else {
        throw err;
      }
    }

    const raw = completion.choices[0]?.message?.content ?? "{}";
    const usage = completion.usage;
    if (usage) {
      await this.recordTokenUsage(
        input.accountId,
        usage.prompt_tokens ?? 0,
        usage.completion_tokens ?? 0
      );
    }

    let parsed = JSON.parse(extractJsonText(raw)) as T;

    if (input.review) {
      const reviewed = await this.reviewer.review(
        parsed,
        input.review,
        async ({ systemPrompt, userPrompt, timeoutMs }) => {
          const { data } = await this.chatJson<{
            passed?: boolean;
            issues?: string[];
            patched?: Record<string, unknown> | null;
          }>({
            accountId: input.accountId,
            tier: "fast",
            temperature: 0.15,
            fastInteractive: true,
            skipQuota: true,
            timeoutMs,
            systemPrompt,
            userPrompt,
          });
          return data;
        }
      );
      parsed = reviewed.data;
    }

    return { data: parsed, raw };
  }

  async *chatStream(input: {
    accountId: string;
    tier: ModelTier;
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
    temperature?: number;
    timeoutMs?: number;
  }): AsyncGenerator<string> {
    const eff = await this.resolveEffectiveConfig(input.accountId);
    if (!eff.apiKey) {
      throw new Error("DEMO_MODE_NO_API_KEY");
    }

    await this.assertAndReserveQuota(input.accountId);

    const model = input.tier === "strong" ? eff.strongModel : eff.fastModel;
    const client = new OpenAI({
      baseURL: eff.baseUrl,
      apiKey: eff.apiKey,
    });

    const isGlmProvider =
      /bigmodel\.cn|z\.ai/i.test(eff.baseUrl) || /^glm-/i.test(model);

    const requestOptions = input.timeoutMs
      ? { timeout: input.timeoutMs }
      : undefined;

    const basePayload: Record<string, unknown> = {
      model,
      temperature: input.temperature ?? 0.5,
      messages: input.messages,
      stream: true,
      stream_options: { include_usage: true },
      ...(isGlmProvider ? { thinking: { type: "disabled" } } : {}),
    };

    let stream: AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>;
    try {
      stream = await client.chat.completions.create(
        basePayload as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming,
        requestOptions
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (/stream_options|thinking|unsupported/i.test(msg)) {
        stream = await client.chat.completions.create(
          {
            model,
            temperature: input.temperature ?? 0.5,
            messages: input.messages,
            stream: true,
          },
          requestOptions
        );
      } else {
        throw err;
      }
    }

    let promptTokens = 0;
    let completionTokens = 0;

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        yield delta;
      }
      if (chunk.usage) {
        promptTokens = chunk.usage.prompt_tokens ?? promptTokens;
        completionTokens = chunk.usage.completion_tokens ?? completionTokens;
      }
    }

    if (promptTokens > 0 || completionTokens > 0) {
      await this.recordTokenUsage(
        input.accountId,
        promptTokens,
        completionTokens
      );
    }
  }

  private async assertAndReserveQuota(accountId: string): Promise<void> {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
      select: { dailyLlmQuota: true },
    });
    if (!account) {
      throw new HttpException("账号不存在", HttpStatus.UNAUTHORIZED);
    }

    const date = new Date().toISOString().slice(0, 10);
    const usage = await this.prisma.dailyUsage.upsert({
      where: { accountId_date: { accountId, date } },
      create: { accountId, date, llmCalls: 1 },
      update: { llmCalls: { increment: 1 } },
    });

    if (usage.llmCalls > account.dailyLlmQuota) {
      throw new HttpException(
        `今日 AI 调用已达配额上限（${account.dailyLlmQuota} 次）`,
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }

  private async recordTokenUsage(
    accountId: string,
    inputTokens: number,
    outputTokens: number
  ): Promise<void> {
    const date = new Date().toISOString().slice(0, 10);
    await this.prisma.dailyUsage.update({
      where: { accountId_date: { accountId, date } },
      data: {
        inputTokens: { increment: inputTokens },
        outputTokens: { increment: outputTokens },
      },
    });
  }
}
