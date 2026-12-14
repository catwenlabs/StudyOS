import { Injectable, Logger } from "@nestjs/common";
import type {
  LearnerHabitProfileDto,
  UpdateHabitProfileRequest,
} from "@studyos/protocol";
import type { FeedbackStyle, PacePreference } from "@studyos/database";
import { PrismaService } from "../../prisma/prisma.service";
import { AiGatewayService } from "../ai/ai-gateway.service";
import {
  mergeDistilledHabit,
  type DistilledHabitPatch,
  type HabitOverrides,
  type HabitState,
} from "./habit-merger";

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((x): x is string => typeof x === "string");
}

function asOverrides(val: unknown): HabitOverrides {
  if (!val || typeof val !== "object" || Array.isArray(val)) return {};
  return val as HabitOverrides;
}

@Injectable()
export class HabitsService {
  private readonly logger = new Logger(HabitsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiGatewayService
  ) {}

  async getOrCreate(profileId: string): Promise<LearnerHabitProfileDto> {
    const habit = await this.prisma.learnerHabitProfile.upsert({
      where: { profileId },
      create: { profileId },
      update: {},
    });
    return this.toDto(habit);
  }

  async updateOverrides(
    profileId: string,
    input: UpdateHabitProfileRequest
  ): Promise<LearnerHabitProfileDto> {
    const existing = await this.prisma.learnerHabitProfile.upsert({
      where: { profileId },
      create: { profileId },
      update: {},
    });

    const prevOverrides = asOverrides(existing.userOverridesJson);
    const nextOverrides: HabitOverrides = {
      ...prevOverrides,
      ...(input.preferredStrategies !== undefined
        ? { preferredStrategies: input.preferredStrategies }
        : {}),
      ...(input.interestAnchors !== undefined
        ? { interestAnchors: input.interestAnchors }
        : {}),
      ...(input.pacePreference !== undefined
        ? { pacePreference: input.pacePreference as PacePreference }
        : {}),
      ...(input.feedbackStyle !== undefined
        ? { feedbackStyle: input.feedbackStyle as FeedbackStyle }
        : {}),
    };

    const merged = mergeDistilledHabit(
      this.toState(existing),
      {},
      nextOverrides
    );

    const updated = await this.prisma.learnerHabitProfile.update({
      where: { profileId },
      data: {
        preferredStrategiesJson: merged.preferredStrategies,
        interestAnchorsJson: merged.interestAnchors,
        pacePreference: merged.pacePreference,
        feedbackStyle: merged.feedbackStyle,
        commonPitfallsJson: merged.commonPitfalls,
        userOverridesJson: nextOverrides as object,
      },
    });

    return this.toDto(updated);
  }

  async distillFromSession(accountId: string, sessionId: string): Promise<void> {
    const session = await this.prisma.classroomSession.findUnique({
      where: { id: sessionId },
      include: {
        profile: true,
        node: true,
        turns: { orderBy: { turnIndex: "asc" } },
        evidences: true,
      },
    });
    if (!session) return;

    const existing = await this.prisma.learnerHabitProfile.upsert({
      where: { profileId: session.profileId },
      create: { profileId: session.profileId },
      update: {},
    });

    const currentState = this.toState(existing);
    const overrides = asOverrides(existing.userOverridesJson);

    // Deterministic baseline extraction from session evidences
    const highScoringStrategies = session.evidences
      .filter((e) => e.score >= 75 && e.strategyUsed)
      .map((e) => e.strategyUsed as string);
    const sessionPitfalls = session.evidences
      .filter((e) => e.misconceptionTag)
      .map((e) => e.misconceptionTag as string);

    let patch: DistilledHabitPatch = {
      effectiveStrategies: highScoringStrategies,
      pitfalls: sessionPitfalls,
    };

    try {
      const transcript = session.turns
        .slice(-12)
        .map(
          (t) =>
            `[${t.role}${t.strategyUsed ? `/${t.strategyUsed}` : ""}]: ${
              t.rawText ?? JSON.stringify(t.blocksJson ?? [])
            }`
        )
        .join("\n");

      const { data } = await this.ai.chatJson<DistilledHabitPatch>({
        accountId,
        tier: "fast",
        temperature: 0.3,
        systemPrompt: [
          "你是 StudyOS 的课后学习习性蒸馏引擎。请根据本节微课堂记录，增量提炼学习者的学习习性，严格返回 JSON。",
          "JSON 字段：effectiveStrategies (string[]，仅限 direct_explain/analogy_story/socratic_probe/feynman_teachback/contrast_boundary/counterexample_shock/visual_chart), discoveredInterests (string[], 如 乐高/篮球/游戏/历史), pacePreference (CONCISE|BALANCED|DETAILED), feedbackStyle (ENCOURAGING|DIRECT|PLAYFUL), pitfalls (string[]), summaryForUser (不超过 90 字的温和中文总结)。",
        ].join("\n"),
        userPrompt: `学习者年龄段：${session.profile.ageBand}\n本节知识点：${session.node.title}\n已有画像：${JSON.stringify(currentState)}\n本节对话：\n${transcript}`,
        review: {
          scene: "habit_distill",
          contextSummary: `课后习性提炼：${session.node.title}`,
        },
      });

      patch = {
        effectiveStrategies: [
          ...(data.effectiveStrategies ?? []),
          ...highScoringStrategies,
        ],
        discoveredInterests: data.discoveredInterests ?? [],
        pacePreference: data.pacePreference,
        feedbackStyle: data.feedbackStyle,
        pitfalls: [...(data.pitfalls ?? []), ...sessionPitfalls],
        summaryForUser: data.summaryForUser,
      };
    } catch (err) {
      this.logger.warn(
        `LLM habit distillation fallback for session ${sessionId}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
      patch.summaryForUser =
        highScoringStrategies.length > 0
          ? `已完成「${session.node.title}」微课堂，你在 ${highScoringStrategies[0]} 等互动方式下吸收较快，系统会在下次学习中优先采用。`
          : currentState.summaryForUser;
    }

    const merged = mergeDistilledHabit(currentState, patch, overrides);

    await this.prisma.learnerHabitProfile.update({
      where: { profileId: session.profileId },
      data: {
        preferredStrategiesJson: merged.preferredStrategies,
        interestAnchorsJson: merged.interestAnchors,
        pacePreference: merged.pacePreference,
        feedbackStyle: merged.feedbackStyle,
        commonPitfallsJson: merged.commonPitfalls,
        summaryForUser: merged.summaryForUser,
      },
    });
  }

  private toState(record: {
    preferredStrategiesJson: unknown;
    interestAnchorsJson: unknown;
    pacePreference: PacePreference;
    feedbackStyle: FeedbackStyle;
    commonPitfallsJson: unknown;
    summaryForUser: string;
  }): HabitState {
    return {
      preferredStrategies: asStringArray(record.preferredStrategiesJson),
      interestAnchors: asStringArray(record.interestAnchorsJson),
      pacePreference: record.pacePreference,
      feedbackStyle: record.feedbackStyle,
      commonPitfalls: asStringArray(record.commonPitfallsJson),
      summaryForUser: record.summaryForUser,
    };
  }

  private toDto(record: {
    id: string;
    profileId: string;
    preferredStrategiesJson: unknown;
    interestAnchorsJson: unknown;
    pacePreference: PacePreference;
    feedbackStyle: FeedbackStyle;
    commonPitfallsJson: unknown;
    summaryForUser: string;
    updatedAt: Date;
  }): LearnerHabitProfileDto {
    return {
      id: record.id,
      profileId: record.profileId,
      preferredStrategies: asStringArray(record.preferredStrategiesJson),
      interestAnchors: asStringArray(record.interestAnchorsJson),
      pacePreference: record.pacePreference,
      feedbackStyle: record.feedbackStyle,
      commonPitfalls: asStringArray(record.commonPitfallsJson),
      summaryForUser: record.summaryForUser,
      updatedAt: record.updatedAt.toISOString(),
    };
  }
}
