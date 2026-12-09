import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  TeachingBlockSchema,
  type ActiveSessionSummaryDto,
  type ClassroomSessionDto,
  type ClassroomTurnDto,
  type CreateClassroomRequest,
  type RespondClassroomRequest,
  type TeachingBlock,
  type TeachingStrategy,
} from "@studyos/protocol";
import type { AgeBand, DampStage, EvidenceDimension } from "@studyos/database";
import { PrismaService } from "../../prisma/prisma.service";
import { AiGatewayService } from "../ai/ai-gateway.service";
import { MasteryService } from "../mastery/mastery.service";
import { HabitsService } from "../habits/habits.service";
import {
  pickInitialStrategy,
  transitionDampState,
  type DampTurnEvaluation,
} from "./damp-engine";
import { assembleSystemPrompt } from "./prompt-assembler";

interface LlmTutorTurnPayload {
  evaluation?: {
    dimension?: EvidenceDimension;
    score?: number;
    isCorrect?: boolean;
    isOralClaimOnly?: boolean;
    passedExplainCheck?: boolean;
    misconceptionTag?: string | null;
    missingPrerequisiteTitle?: string | null;
  };
  blocks?: unknown[];
  summaryMarkdown?: string | null;
}

export interface TurnRespondOutcome {
  turn: ClassroomTurnDto;
  stageUpdate: {
    dampStage: DampStage;
    activeStrategy: TeachingStrategy;
    turnCount: number;
    inBacktrack: boolean;
    backtrackTopic: string | null;
    reason: string;
  };
  masteryPreview: {
    nodeId: string;
    masteryScore: number;
    confidence: number;
    status: string;
  };
  sessionCompleted: {
    summaryMarkdown: string;
    nextRecommendedNodeId: string | null;
  } | null;
}

const INTERACTIVE_TYPES = new Set([
  "socratic_prompt",
  "feynman_check",
  "quiz",
  "tap_choice",
]);

function normalizeRawBlock(raw: Record<string, unknown>): Record<string, unknown> {
  // Strip null/undefined optional properties so Zod .optional() never rejects LLM `null`s
  const obj: Record<string, unknown> = {
    id: typeof raw.id === "string" && raw.id ? raw.id : `blk_${randomUUID().slice(0, 8)}`,
  };
  for (const [k, v] of Object.entries(raw)) {
    if (v !== null && v !== undefined) {
      obj[k] = v;
    }
  }

  if (obj.type === "socratic_prompt") {
    obj.question = obj.question ?? obj.prompt ?? obj.text ?? "";
  } else if (obj.type === "feynman_check") {
    obj.prompt = obj.prompt ?? obj.question ?? obj.text ?? "";
    obj.targetAudience = obj.targetAudience ?? "零基础的朋友";
  } else if (obj.type === "quiz") {
    obj.questionId = obj.questionId ?? `q_${randomUUID().slice(0, 6)}`;
    const rawType = String(obj.questionType ?? "").toLowerCase();
    if (["short_answer", "open", "text", "essay", "subjective"].includes(rawType)) {
      obj.questionType = "short_answer";
    } else if (["multi", "multiple", "checkbox"].includes(rawType)) {
      obj.questionType = "multi";
    } else if (rawType === "single") {
      obj.questionType = "single";
    } else {
      obj.questionType = Array.isArray(obj.options) && obj.options.length > 0 ? "single" : "short_answer";
    }

    if (!obj.stem) {
      if (Array.isArray(obj.questions)) {
        obj.stem = obj.questions.map((q, i) => `${i + 1}. ${String(q)}`).join("\n");
      } else {
        obj.stem = obj.question ?? obj.prompt ?? "";
      }
    }

    if (Array.isArray(obj.options)) {
      obj.options = obj.options.map((opt, idx) =>
        typeof opt === "string"
          ? { id: `opt_${idx + 1}`, label: opt }
          : opt
      );
    }
  } else if (obj.type === "tap_choice") {
    obj.questionId = obj.questionId ?? `q_${randomUUID().slice(0, 6)}`;
    obj.prompt = obj.prompt ?? obj.question ?? obj.stem ?? "";
    if (Array.isArray(obj.choices)) {
      obj.choices = obj.choices.map((c, idx) =>
        typeof c === "string" ? { id: `c_${idx + 1}`, label: c } : c
      );
    }
  } else if (obj.type === "explanation") {
    obj.markdown = obj.markdown ?? obj.content ?? obj.text ?? "";
  }

  return obj;
}

function sanitizeBlocks(
  rawBlocks: unknown[],
  fallbackText: string,
  ensureInteractive?: {
    nodeTitle: string;
    strategy: TeachingStrategy;
    isChild: boolean;
  }
): TeachingBlock[] {
  const valid: TeachingBlock[] = [];
  let hasInteractive = false;
  for (const item of rawBlocks) {
    if (!item || typeof item !== "object") continue;
    const normalized = normalizeRawBlock(item as Record<string, unknown>);
    const parsed = TeachingBlockSchema.safeParse(normalized);
    if (parsed.success) {
      if (INTERACTIVE_TYPES.has(parsed.data.type)) {
        if (hasInteractive) {
          // Allow at most 1 interactive block per turn so multiple submit buttons never conflict
          continue;
        }
        hasInteractive = true;
      }
      valid.push(parsed.data);
    }
  }
  if (valid.length === 0) {
    valid.push({
      id: `blk_${randomUUID().slice(0, 8)}`,
      type: "explanation",
      markdown: fallbackText,
    });
  }

  if (
    ensureInteractive &&
    !valid.some((b) => INTERACTIVE_TYPES.has(b.type))
  ) {
    if (ensureInteractive.isChild) {
      valid.push({
        id: `blk_${randomUUID().slice(0, 8)}`,
        type: "tap_choice",
        questionId: `q_${randomUUID().slice(0, 6)}`,
        prompt: `看完刚才的内容，你觉得「${ensureInteractive.nodeTitle}」现在清楚了吗？`,
        choices: [
          { id: "ok", label: "清楚啦，考考我吧！", emoji: "🚀" },
          { id: "more", label: "再举个生活例子讲讲", emoji: "💡" },
        ],
      });
    } else if (ensureInteractive.strategy === "feynman_teachback") {
      valid.push({
        id: `blk_${randomUUID().slice(0, 8)}`,
        type: "feynman_check",
        prompt:
          "结合刚才讲过的这部分内容，试着用你自己的话复述一下其中的核心逻辑（只讲刚才学过的部分即可，没讲到的不用管）。",
        targetAudience: "零基础的朋友",
      });
    } else {
      valid.push({
        id: `blk_${randomUUID().slice(0, 8)}`,
        type: "socratic_prompt",
        question:
          "结合刚才讲过的这一小段内容，你觉得哪一点最清楚，或者还有哪个地方有点模糊？也可以说说你的直观理解。",
        hint: "不需要背定义，只聊刚才刚讲过的内容即可。",
      });
    }
  }

  return valid;
}

function isOralClaimOnlyHeuristic(message: string): boolean {
  const trimmed = message.trim();
  if (trimmed.length > 14) return false;
  return /^(懂了|明白了|知道了|会了|好的|ok|okay|嗯|嗯嗯|明白|了解)[！!。.~～]*$/i.test(
    trimmed
  );
}

@Injectable()
export class ClassroomService {
  private readonly logger = new Logger(ClassroomService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiGatewayService,
    private readonly masteryService: MasteryService,
    private readonly habitsService: HabitsService
  ) {}

  async listActiveSessions(
    profileId: string
  ): Promise<ActiveSessionSummaryDto[]> {
    const sessions = await this.prisma.classroomSession.findMany({
      where: { profileId, status: { in: ["ACTIVE", "PAUSED"] } },
      include: {
        goal: { select: { title: true } },
        node: { select: { title: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 6,
    });

    return sessions.map((s) => ({
      id: s.id,
      goalId: s.goalId,
      goalTitle: s.goal.title,
      nodeId: s.nodeId,
      nodeTitle: s.node.title,
      mode: s.mode,
      dampStage: s.dampStage,
      turnCount: s.turnCount,
      updatedAt: s.updatedAt.toISOString(),
    }));
  }

  async createOrResume(
    accountId: string,
    profileId: string,
    input: CreateClassroomRequest
  ): Promise<ClassroomSessionDto> {
    const node = await this.prisma.knowledgeNode.findFirst({
      where: { id: input.nodeId, goal: { profileId } },
      include: {
        goal: true,
        incomingEdges: { include: { sourceNode: true } },
        outgoingEdges: { include: { targetNode: true } },
      },
    });
    if (!node) {
      throw new NotFoundException("知识节点不存在");
    }

    if (!input.forceNew) {
      const existing = await this.prisma.classroomSession.findFirst({
        where: {
          profileId,
          nodeId: node.id,
          mode: input.mode,
          status: { in: ["ACTIVE", "PAUSED", "COMPLETED"] },
        },
        orderBy: { updatedAt: "desc" },
      });
      if (existing) {
        return this.getSession(profileId, existing.id);
      }
    }

    const profile = await this.prisma.learnerProfile.findUniqueOrThrow({
      where: { id: profileId },
    });
    const habit = await this.habitsService.getOrCreate(profileId);
    const initial = pickInitialStrategy(
      profile.ageBand,
      input.mode,
      habit.preferredStrategies
    );

    const session = await this.prisma.classroomSession.create({
      data: {
        profileId,
        goalId: node.goalId,
        nodeId: node.id,
        mode: input.mode,
        dampStage: initial.stage,
        activeStrategy: initial.strategy,
        status: "ACTIVE",
      },
    });

    if (node.status === "NOT_STARTED") {
      await this.prisma.knowledgeNode.update({
        where: { id: node.id },
        data: { status: "IN_PROGRESS", lastStudiedAt: new Date() },
      });
    }

    const prerequisiteTitles = node.incomingEdges
      .filter((e) => e.edgeType === "PREREQUISITE")
      .map((e) => e.sourceNode.title);
    const relatedTitles = [
      ...node.incomingEdges
        .filter((e) => e.edgeType === "RELATED")
        .map((e) => e.sourceNode.title),
      ...node.outgoingEdges
        .filter((e) => e.edgeType === "RELATED")
        .map((e) => e.targetNode.title),
    ];

    const openingBlocks = await this.generateOpeningBlocks({
      accountId,
      ageBand: profile.ageBand,
      learnerName: profile.name,
      goalTitle: node.goal.title,
      diagnosticContext: node.goal.diagnosticContext,
      nodeTitle: node.title,
      nodeSummary: node.summary,
      prerequisiteTitles,
      relatedTitles,
      dampStage: initial.stage,
      activeStrategy: initial.strategy,
      mode: input.mode,
      habit,
    });

    await this.prisma.classroomTurn.create({
      data: {
        sessionId: session.id,
        turnIndex: 1,
        role: "TUTOR",
        blocksJson: openingBlocks as unknown as object,
        strategyUsed: initial.strategy,
        dampStage: initial.stage,
      },
    });

    await this.prisma.learningEvent.create({
      data: {
        profileId,
        sessionId: session.id,
        nodeId: node.id,
        eventType: "session_started",
        payloadJson: { mode: input.mode, initialStage: initial.stage },
      },
    });

    return this.getSession(profileId, session.id);
  }

  async getSession(
    profileId: string,
    sessionId: string
  ): Promise<ClassroomSessionDto> {
    const session = await this.prisma.classroomSession.findFirst({
      where: { id: sessionId, profileId },
      include: {
        goal: { select: { title: true } },
        node: true,
        turns: { orderBy: { turnIndex: "asc" } },
      },
    });
    if (!session) {
      throw new NotFoundException("微课堂会话不存在");
    }

    return {
      id: session.id,
      profileId: session.profileId,
      goalId: session.goalId,
      goalTitle: session.goal.title,
      nodeId: session.nodeId,
      nodeTitle: session.node.title,
      nodeSummary: session.node.summary,
      nodeMasteryScore: session.node.masteryScore,
      nodeConfidence: session.node.confidence,
      nodeStatus: session.node.status,
      mode: session.mode,
      dampStage: session.dampStage,
      activeStrategy: session.activeStrategy as TeachingStrategy,
      turnCount: session.turnCount,
      consecutiveErrors: session.consecutiveErrors,
      inBacktrack: session.inBacktrack,
      backtrackTopic: session.backtrackTopic,
      summaryMarkdown: session.summaryMarkdown,
      status: session.status,
      startedAt: session.startedAt.toISOString(),
      completedAt: session.completedAt?.toISOString() ?? null,
      turns: session.turns.map((t) => ({
        id: t.id,
        turnIndex: t.turnIndex,
        role: t.role,
        rawText: t.rawText,
        blocks: Array.isArray(t.blocksJson)
          ? sanitizeBlocks(t.blocksJson, t.rawText ?? "")
          : [],
        strategyUsed: t.strategyUsed,
        dampStage: t.dampStage,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  }

  async respond(
    accountId: string,
    profileId: string,
    sessionId: string,
    input: RespondClassroomRequest
  ): Promise<TurnRespondOutcome> {
    const session = await this.prisma.classroomSession.findFirst({
      where: { id: sessionId, profileId },
      include: {
        profile: true,
        goal: true,
        node: {
          include: {
            incomingEdges: { include: { sourceNode: true } },
            outgoingEdges: { include: { targetNode: true } },
          },
        },
        turns: { orderBy: { turnIndex: "asc" } },
        evidences: true,
      },
    });
    if (!session) {
      throw new NotFoundException("微课堂会话不存在");
    }

    const nextTurnIndex = session.turns.length + 1;
    await this.prisma.classroomTurn.create({
      data: {
        sessionId: session.id,
        turnIndex: nextTurnIndex,
        role: "LEARNER",
        rawText: input.message.trim(),
        dampStage: session.dampStage,
      },
    });

    await this.prisma.learningEvent.create({
      data: {
        profileId,
        sessionId: session.id,
        nodeId: session.nodeId,
        eventType: "learner_responded",
        payloadJson: {
          message: input.message.trim(),
          questionId: input.questionId ?? null,
          selectedChoiceIds: input.selectedChoiceIds ?? [],
        },
      },
    });

    const habit = await this.habitsService.getOrCreate(profileId);
    const hasPassedExplainGate = session.evidences.some(
      (e) =>
        (e.dimension === "EXPLAIN" || e.dimension === "TRANSFER") &&
        e.score >= 75
    );

    const prerequisiteTitles = session.node.incomingEdges
      .filter((e) => e.edgeType === "PREREQUISITE")
      .map((e) => e.sourceNode.title);
    const relatedTitles = [
      ...session.node.incomingEdges
        .filter((e) => e.edgeType === "RELATED")
        .map((e) => e.sourceNode.title),
      ...session.node.outgoingEdges
        .filter((e) => e.edgeType === "RELATED")
        .map((e) => e.targetNode.title),
    ];

    // Step 1: Evaluate learner response & draft tutor payload
    const llmResult = await this.evaluateAndDraftTurn({
      accountId,
      session,
      habit,
      prerequisiteTitles,
      relatedTitles,
      learnerMessage: input.message.trim(),
      hasPassedExplainGate,
    });

    const oralOnly =
      Boolean(llmResult.evaluation.isOralClaimOnly) ||
      isOralClaimOnlyHeuristic(input.message);

    const evalForStateMachine: DampTurnEvaluation = {
      score: oralOnly ? Math.min(55, llmResult.evaluation.score) : llmResult.evaluation.score,
      isCorrect: oralOnly ? false : llmResult.evaluation.isCorrect,
      isOralClaimOnly: oralOnly,
      missingPrerequisiteTitle: llmResult.evaluation.missingPrerequisiteTitle,
      passedExplainCheck:
        !oralOnly &&
        (Boolean(llmResult.evaluation.passedExplainCheck) ||
          llmResult.evaluation.dimension === "EXPLAIN"),
    };

    const transition = transitionDampState(
      {
        mode: session.mode,
        ageBand: session.profile.ageBand,
        stage: session.dampStage,
        activeStrategy: session.activeStrategy as TeachingStrategy,
        turnCount: session.turnCount,
        consecutiveErrors: session.consecutiveErrors,
        inBacktrack: session.inBacktrack,
        backtrackTopic: session.backtrackTopic,
        hasPassedExplainGate,
        preferredStrategies: habit.preferredStrategies,
      },
      evalForStateMachine
    );

    // Record structured evidence
    await this.prisma.learningEvidence.create({
      data: {
        profileId,
        nodeId: session.nodeId,
        sessionId: session.id,
        dimension: llmResult.evaluation.dimension,
        score: evalForStateMachine.score,
        confidence: oralOnly ? 0.3 : 0.75,
        misconceptionTag: llmResult.evaluation.misconceptionTag ?? null,
        strategyUsed: session.activeStrategy,
      },
    });

    // If backtrack triggered on a known prerequisite node in the graph, mark it NEEDS_REVIEW
    if (transition.inBacktrack && transition.backtrackTopic) {
      const matchedPrereq = session.node.incomingEdges.find(
        (e) =>
          e.edgeType === "PREREQUISITE" &&
          e.sourceNode.title.includes(transition.backtrackTopic!)
      );
      if (matchedPrereq) {
        await this.prisma.knowledgeNode.update({
          where: { id: matchedPrereq.sourceNodeId },
          data: { status: "NEEDS_REVIEW" },
        });
      }
    }

    // Recalculate node mastery
    let updatedNode =
      session.mode === "QUICK_REVIEW" && transition.shouldComplete
        ? await this.masteryService.recordQuickReviewOutcome(
            session.nodeId,
            evalForStateMachine.score >= 75
          )
        : await this.masteryService.recalculateNode(profileId, session.nodeId);

    if (!updatedNode) {
      updatedNode = session.node;
    }

    const summaryMarkdown = transition.shouldComplete
      ? llmResult.summaryMarkdown ||
        `已完成「${session.node.title}」微课堂，当前掌握度 ${updatedNode.masteryScore}%。`
      : null;

    const rawFinalBlocks = transition.shouldComplete
      ? llmResult.blocks.filter((b) => !INTERACTIVE_TYPES.has(b.type))
      : llmResult.blocks;

    const finalBlocks = sanitizeBlocks(
      rawFinalBlocks,
      transition.shouldComplete
        ? summaryMarkdown || `恭喜完成「${session.node.title}」学习！`
        : "我们继续深入探索这个概念。",
      transition.shouldComplete
        ? undefined
        : {
            nodeTitle: session.node.title,
            strategy: transition.nextStrategy,
            isChild:
              session.profile.ageBand === "CHILD" ||
              session.profile.ageBand === "EARLY_CHILDHOOD",
          }
    );

    const tutorTurn = await this.prisma.classroomTurn.create({
      data: {
        sessionId: session.id,
        turnIndex: nextTurnIndex + 1,
        role: "TUTOR",
        blocksJson: finalBlocks as unknown as object,
        strategyUsed: transition.nextStrategy,
        dampStage: transition.nextStage,
      },
    });

    await this.prisma.classroomSession.update({
      where: { id: session.id },
      data: {
        dampStage: transition.nextStage,
        activeStrategy: transition.nextStrategy,
        turnCount: session.turnCount + 1,
        consecutiveErrors: transition.consecutiveErrors,
        inBacktrack: transition.inBacktrack,
        backtrackTopic: transition.backtrackTopic,
        status: transition.shouldComplete ? "COMPLETED" : "ACTIVE",
        summaryMarkdown,
        completedAt: transition.shouldComplete ? new Date() : null,
      },
    });

    let nextRecommendedNodeId: string | null = null;
    if (transition.shouldComplete) {
      nextRecommendedNodeId = await this.findNextRecommendedNode(
        session.goalId,
        session.nodeId
      );
      // Fire-and-forget post-session habit distillation
      void this.habitsService.distillFromSession(accountId, session.id);
    }

    return {
      turn: {
        id: tutorTurn.id,
        turnIndex: tutorTurn.turnIndex,
        role: tutorTurn.role,
        rawText: tutorTurn.rawText,
        blocks: finalBlocks,
        strategyUsed: tutorTurn.strategyUsed,
        dampStage: tutorTurn.dampStage,
        createdAt: tutorTurn.createdAt.toISOString(),
      },
      stageUpdate: {
        dampStage: transition.nextStage,
        activeStrategy: transition.nextStrategy,
        turnCount: session.turnCount + 1,
        inBacktrack: transition.inBacktrack,
        backtrackTopic: transition.backtrackTopic,
        reason: transition.reason,
      },
      masteryPreview: {
        nodeId: updatedNode.id,
        masteryScore: updatedNode.masteryScore,
        confidence: updatedNode.confidence,
        status: updatedNode.status,
      },
      sessionCompleted: transition.shouldComplete
        ? {
            summaryMarkdown: summaryMarkdown!,
            nextRecommendedNodeId,
          }
        : null,
    };
  }

  async completeSession(
    accountId: string,
    profileId: string,
    sessionId: string
  ) {
    const session = await this.prisma.classroomSession.findFirst({
      where: { id: sessionId, profileId },
      include: { node: true },
    });
    if (!session) {
      throw new NotFoundException("微课堂会话不存在");
    }

    const updatedNode = await this.masteryService.recalculateNode(
      profileId,
      session.nodeId
    );
    const summaryMarkdown =
      session.summaryMarkdown ||
      `本次「${session.node.title}」微课堂已结算。当前掌握度：${
        updatedNode?.masteryScore ?? session.node.masteryScore
      }%。系统已将本节互动记录纳入你的个人学习习性画像。`;

    await this.prisma.classroomSession.update({
      where: { id: session.id },
      data: {
        status: "COMPLETED",
        dampStage: "COMPLETED",
        summaryMarkdown,
        completedAt: new Date(),
      },
    });

    // Non-blocking background post-lesson deep analysis & habit distillation
    void this.habitsService.distillFromSession(accountId, session.id);
    const nextRecommendedNodeId = await this.findNextRecommendedNode(
      session.goalId,
      session.nodeId
    );

    return {
      sessionId: session.id,
      summaryMarkdown,
      masteryScore: updatedNode?.masteryScore ?? session.node.masteryScore,
      status: updatedNode?.status ?? session.node.status,
      nextRecommendedNodeId,
    };
  }

  private async findNextRecommendedNode(
    goalId: string,
    currentNodeId: string
  ): Promise<string | null> {
    const nextNode = await this.prisma.knowledgeNode.findFirst({
      where: {
        goalId,
        id: { not: currentNodeId },
        status: { in: ["NOT_STARTED", "IN_PROGRESS", "NEEDS_REVIEW"] },
      },
      orderBy: [{ status: "asc" }, { orderIndex: "asc" }],
      select: { id: true },
    });
    return nextNode?.id ?? null;
  }

  private async generateOpeningBlocks(input: {
    accountId: string;
    ageBand: AgeBand;
    learnerName: string;
    goalTitle: string;
    diagnosticContext?: string | null;
    nodeTitle: string;
    nodeSummary: string;
    prerequisiteTitles: string[];
    relatedTitles: string[];
    dampStage: DampStage;
    activeStrategy: TeachingStrategy;
    mode: "LEARN" | "QUICK_REVIEW";
    habit: {
      preferredStrategies: string[];
      interestAnchors: string[];
      pacePreference: "CONCISE" | "BALANCED" | "DETAILED";
      feedbackStyle: "ENCOURAGING" | "DIRECT" | "PLAYFUL";
      commonPitfalls: string[];
    };
  }): Promise<TeachingBlock[]> {
    const isChild =
      input.ageBand === "CHILD" || input.ageBand === "EARLY_CHILDHOOD";

    try {
      const systemPrompt = assembleSystemPrompt({
        ageBand: input.ageBand,
        learnerName: input.learnerName,
        goalTitle: input.goalTitle,
        diagnosticContext: input.diagnosticContext,
        nodeTitle: input.nodeTitle,
        nodeSummary: input.nodeSummary,
        prerequisiteTitles: input.prerequisiteTitles,
        relatedTitles: input.relatedTitles,
        dampStage: input.dampStage,
        activeStrategy: input.activeStrategy,
        inBacktrack: false,
        backtrackTopic: null,
        habit: input.habit,
      });

      const { data } = await this.ai.chatJson<LlmTutorTurnPayload>({
        accountId: input.accountId,
        tier: "strong",
        temperature: 0.5,
        fastInteractive: true,
        systemPrompt,
        userPrompt:
          input.mode === "QUICK_REVIEW"
            ? `请为「${input.nodeTitle}」生成 3 分钟快速回忆小测的开场互动（1 个引导块 + 1 个回忆/费曼检测块）。`
            : `请为「${input.nodeTitle}」生成微课堂开场：先用简短引言说明今天目标，再用 1 个低负担诊断问题了解学习者当前直觉。`,
      });

      if (Array.isArray(data.blocks) && data.blocks.length > 0) {
        return sanitizeBlocks(data.blocks, `欢迎来到「${input.nodeTitle}」微课堂！`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== "DEMO_MODE_NO_API_KEY") {
        this.logger.error(
          `Opening turn LLM error for "${input.nodeTitle}": ${msg}`
        );
        throw new Error(`AI 模型调用失败：${msg}`);
      }
      this.logger.warn(`Opening turn demo fallback for "${input.nodeTitle}"`);
    }

    if (isChild) {
      return [
        {
          id: `blk_${randomUUID().slice(0, 8)}`,
          type: "story_card",
          character: "AI 探索伙伴",
          emoji: "🚀",
          title: `欢迎来到「${input.nodeTitle}」冒险站！`,
          narration: `${input.learnerName}，今天我们一起用小故事来解开「${input.nodeTitle}」的秘密：${input.nodeSummary}`,
        },
        {
          id: `blk_${randomUUID().slice(0, 8)}`,
          type: "tap_choice",
          questionId: `q_${randomUUID().slice(0, 6)}`,
          prompt: `出发前先告诉我，你以前听说过「${input.nodeTitle}」吗？`,
          choices: [
            { id: "c1", label: "完全没听过，从头探险！", emoji: "🌱" },
            { id: "c2", label: "听说过一点点，想弄更明白", emoji: "🔍" },
            { id: "c3", label: "我很熟，直接挑战小题目！", emoji: "⚡" },
          ],
        },
      ];
    }

    return [
      {
        id: `blk_${randomUUID().slice(0, 8)}`,
        type: "explanation",
        title:
          input.mode === "QUICK_REVIEW"
            ? `3 分钟间隔复习：${input.nodeTitle}`
            : `微课堂启动：${input.nodeTitle}`,
        markdown: `${input.nodeSummary}\n\n在正式展开前，我们先用 1 个小问题快速定位你对这个概念的当前直觉。`,
      },
      input.mode === "QUICK_REVIEW"
        ? {
            id: `blk_${randomUUID().slice(0, 8)}`,
            type: "feynman_check",
            prompt: `不看笔记，试着用 2~3 句话把「${input.nodeTitle}」的核心原理讲给一个刚入门的朋友听。`,
            targetAudience: "零基础的朋友",
          }
        : {
            id: `blk_${randomUUID().slice(0, 8)}`,
            type: "socratic_prompt",
            question: `凭你的直觉，「${input.nodeTitle}」最核心想解决什么问题？用你自己的话随便说说即可。`,
            hint: "不需要标准答案，说出你的第一反应就能帮我为你定制最快的讲解路径。",
          },
    ];
  }

  private async evaluateAndDraftTurn(input: {
    accountId: string;
    session: {
      id: string;
      mode: "LEARN" | "QUICK_REVIEW";
      dampStage: DampStage;
      activeStrategy: string;
      turnCount: number;
      inBacktrack: boolean;
      backtrackTopic: string | null;
      profile: { name: string; ageBand: AgeBand };
      goal: { title: string; diagnosticContext: string | null };
      node: { title: string; summary: string };
      turns: Array<{ role: string; rawText: string | null; blocksJson: unknown }>;
    };
    habit: {
      preferredStrategies: string[];
      interestAnchors: string[];
      pacePreference: "CONCISE" | "BALANCED" | "DETAILED";
      feedbackStyle: "ENCOURAGING" | "DIRECT" | "PLAYFUL";
      commonPitfalls: string[];
    };
    prerequisiteTitles: string[];
    relatedTitles: string[];
    learnerMessage: string;
    hasPassedExplainGate: boolean;
  }): Promise<{
    evaluation: {
      dimension: EvidenceDimension;
      score: number;
      isCorrect: boolean;
      isOralClaimOnly?: boolean;
      passedExplainCheck?: boolean;
      misconceptionTag?: string | null;
      missingPrerequisiteTitle?: string | null;
    };
    blocks: TeachingBlock[];
    summaryMarkdown: string | null;
  }> {
    const isChild =
      input.session.profile.ageBand === "CHILD" ||
      input.session.profile.ageBand === "EARLY_CHILDHOOD";

    try {
      const systemPrompt = assembleSystemPrompt({
        ageBand: input.session.profile.ageBand,
        learnerName: input.session.profile.name,
        goalTitle: input.session.goal.title,
        diagnosticContext: input.session.goal.diagnosticContext,
        nodeTitle: input.session.node.title,
        nodeSummary: input.session.node.summary,
        prerequisiteTitles: input.prerequisiteTitles,
        relatedTitles: input.relatedTitles,
        dampStage: input.session.dampStage,
        activeStrategy: input.session.activeStrategy as TeachingStrategy,
        inBacktrack: input.session.inBacktrack,
        backtrackTopic: input.session.backtrackTopic,
        habit: input.habit,
      });

      const historyText = input.session.turns
        .slice(-6)
        .map(
          (t) =>
            `${t.role}: ${t.rawText ?? JSON.stringify(t.blocksJson ?? [])}`
        )
        .join("\n");

      const { data } = await this.ai.chatJson<LlmTutorTurnPayload>({
        accountId: input.accountId,
        tier: "strong",
        temperature: 0.45,
        fastInteractive: true,
        systemPrompt,
        userPrompt: `最近课堂对话：\n${historyText}\n\n学习者最新回复：${input.learnerMessage}\n\n请先客观评估该回复，并输出下一批 TeachingBlock。`,
      });

      const ev = data.evaluation ?? {};
      const validDims: EvidenceDimension[] = [
        "CONCEPT",
        "EXPLAIN",
        "APPLY",
        "TRANSFER",
      ];
      const dimension: EvidenceDimension = validDims.includes(
        ev.dimension as EvidenceDimension
      )
        ? (ev.dimension as EvidenceDimension)
        : "CONCEPT";

      return {
        evaluation: {
          dimension,
          score: Math.max(0, Math.min(100, Math.round(ev.score ?? 70))),
          isCorrect: ev.isCorrect ?? (ev.score ?? 70) >= 65,
          isOralClaimOnly: Boolean(ev.isOralClaimOnly),
          passedExplainCheck: Boolean(ev.passedExplainCheck),
          misconceptionTag: ev.misconceptionTag ?? null,
          missingPrerequisiteTitle: ev.missingPrerequisiteTitle ?? null,
        },
        blocks: sanitizeBlocks(
          Array.isArray(data.blocks) ? data.blocks : [],
          "我们继续深入探索这个概念。"
        ),
        summaryMarkdown: data.summaryMarkdown ?? null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== "DEMO_MODE_NO_API_KEY") {
        this.logger.error(
          `Turn LLM error for session ${input.session.id}: ${msg}`
        );
        throw new Error(`AI 模型调用失败：${msg}`);
      }
      this.logger.warn(`Turn demo fallback for session ${input.session.id}`);
      return this.buildFallbackTurn(
        input.session.node.title,
        input.session.node.summary,
        input.session.dampStage,
        input.learnerMessage,
        input.habit.interestAnchors[0] || (isChild ? "搭乐高积木" : "日常消费决策"),
        isChild
      );
    }
  }

  private buildFallbackTurn(
    nodeTitle: string,
    nodeSummary: string,
    stage: DampStage,
    learnerMessage: string,
    anchor: string,
    isChild: boolean
  ) {
    const oralOnly = isOralClaimOnlyHeuristic(learnerMessage);
    const hasSubstantiveAnswer = !oralOnly && learnerMessage.length >= 8;

    if (isChild) {
      return {
        evaluation: {
          dimension: (stage === "PROVE" ? "TRANSFER" : "EXPLAIN") as EvidenceDimension,
          score: hasSubstantiveAnswer ? 82 : 55,
          isCorrect: hasSubstantiveAnswer,
          isOralClaimOnly: oralOnly,
          passedExplainCheck: hasSubstantiveAnswer && stage !== "DIAGNOSE",
        },
        blocks: [
          {
            id: `blk_${randomUUID().slice(0, 8)}`,
            type: "story_card" as const,
            character: "AI 探索伙伴",
            emoji: "🌟",
            title: `用「${anchor}」来理解${nodeTitle}`,
            narration: oralOnly
              ? `先别急着说懂啦！试着用你自己的话告诉我，如果用「${anchor}」来打比方，${nodeTitle}像什么呢？`
              : `很棒的思考！就像「${anchor}」一样，${nodeSummary} 我们再来闯一小关确认你完全掌握！`,
          },
          {
            id: `blk_${randomUUID().slice(0, 8)}`,
            type: "tap_choice" as const,
            questionId: `q_${randomUUID().slice(0, 6)}`,
            prompt: `下面哪种说法最符合「${nodeTitle}」的特点？`,
            choices: [
              { id: "a", label: `抓住核心规律并在生活中用起来`, emoji: "🎯" },
              { id: "b", label: `只要死记硬背名字不用理解原因`, emoji: "🙈" },
            ],
          },
        ],
        summaryMarkdown: `太棒了！你已经通过故事和闯关掌握了「${nodeTitle}」的核心小秘密！`,
      };
    }

    return {
      evaluation: {
        dimension: (stage === "PROVE"
          ? "TRANSFER"
          : stage === "MASTER"
            ? "EXPLAIN"
            : "CONCEPT") as EvidenceDimension,
        score: hasSubstantiveAnswer ? 82 : 52,
        isCorrect: hasSubstantiveAnswer,
        isOralClaimOnly: oralOnly,
        passedExplainCheck: hasSubstantiveAnswer && stage !== "DIAGNOSE",
      },
      blocks: oralOnly
        ? [
            {
              id: `blk_${randomUUID().slice(0, 8)}`,
              type: "feynman_check" as const,
              prompt: `先别停留在“懂了”的感觉——请不看提示，用你自己的话解释一下「${nodeTitle}」背后的因果逻辑，并举一个具体例子。`,
              targetAudience: "一个完全没接触过这个领域的朋友",
            },
          ]
        : [
            {
              id: `blk_${randomUUID().slice(0, 8)}`,
              type: "analogy" as const,
              title: `用「${anchor}」锚定「${nodeTitle}」`,
              familiarDomain: anchor,
              scenario: `把「${nodeTitle}」放进你熟悉的「${anchor}」场景中思考：${nodeSummary}`,
              mappings: [
                { familiar: `${anchor}中的核心约束`, target: `${nodeTitle}的关键前提` },
                { familiar: `${anchor}中的结果变化`, target: `${nodeTitle}的输出效应` },
              ],
            },
            {
              id: `blk_${randomUUID().slice(0, 8)}`,
              type: "socratic_prompt" as const,
              question: `顺着刚才的思路：如果「${nodeTitle}」里的核心条件突然反转，你觉得结果会怎么变化？为什么？`,
              hint: "试着写出“因为……所以……”的因果链。",
            },
          ],
      summaryMarkdown: `已完成「${nodeTitle}」微课堂核心推导与迁移验证，掌握度已同步更新至学习图谱。`,
    };
  }
}
