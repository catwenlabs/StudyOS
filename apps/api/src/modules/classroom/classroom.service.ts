import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  sanitizeMermaidCode,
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
import { buildCardDiversityPlan } from "./card-diversity";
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
  } else if (obj.type === "story_card") {
    obj.character = obj.character ?? "案例观察";
    obj.narration = obj.narration ?? obj.content ?? obj.markdown ?? obj.text ?? "";
  } else if (obj.type === "analogy") {
    obj.title = obj.title ?? "生活类比";
    obj.familiarDomain = obj.familiarDomain ?? "日常场景";
    obj.scenario = obj.scenario ?? obj.description ?? obj.content ?? "";
    if (!Array.isArray(obj.mappings)) {
      obj.mappings = [];
    }
  } else if (obj.type === "diagram") {
    obj.title = obj.title ?? "概念图解";
    const validKinds = new Set(["default", "start", "end", "decision", "highlight"]);
    if (Array.isArray(obj.nodes) && obj.nodes.length > 0) {
      const seenIds = new Set<string>();
      const normalizedNodes = obj.nodes
        .map((rawNode, idx) => {
          if (!rawNode || typeof rawNode !== "object") return null;
          const n = rawNode as Record<string, unknown>;
          const id = String(n.id ?? `n${idx + 1}`).trim();
          const label = String(n.label ?? n.title ?? n.text ?? n.name ?? "").trim();
          if (!id || !label || seenIds.has(id)) return null;
          seenIds.add(id);
          const sublabel = n.sublabel ? String(n.sublabel).trim() : undefined;
          const rawKind = typeof n.kind === "string" ? n.kind.trim().toLowerCase() : undefined;
          const kind = rawKind && validKinds.has(rawKind) ? rawKind : undefined;
          return {
            id,
            label,
            ...(sublabel ? { sublabel } : {}),
            ...(kind ? { kind } : {}),
          };
        })
        .filter((n): n is NonNullable<typeof n> => Boolean(n));

      const rawEdges = Array.isArray(obj.edges) ? obj.edges : [];
      const normalizedEdges = rawEdges
        .map((rawEdge) => {
          if (!rawEdge || typeof rawEdge !== "object") return null;
          const e = rawEdge as Record<string, unknown>;
          const from = String(e.from ?? e.source ?? "").trim();
          const to = String(e.to ?? e.target ?? "").trim();
          if (!from || !to || !seenIds.has(from) || !seenIds.has(to)) return null;
          const label = e.label ? String(e.label).trim() : undefined;
          const style = e.style === "dashed" ? "dashed" : e.style === "solid" ? "solid" : undefined;
          return {
            from,
            to,
            ...(label ? { label } : {}),
            ...(style ? { style } : {}),
          };
        })
        .filter((e): e is NonNullable<typeof e> => Boolean(e));

      const rawDir = typeof obj.direction === "string" ? obj.direction.toUpperCase() : "";
      obj.direction = rawDir === "LR" ? "LR" : "TB";
      obj.nodes = normalizedNodes;
      obj.edges = normalizedEdges;
      delete obj.mermaid;
    } else {
      const rawMermaid = String(
        obj.mermaid ?? obj.code ?? obj.diagram ?? obj.content ?? ""
      );
      obj.mermaid = sanitizeMermaidCode(rawMermaid);
    }
  }

  return obj;
}

function sanitizeBlocks(
  rawBlocks: unknown[],
  fallbackText: string,
  ensureInteractive?: {
    nodeTitle: string;
    strategy: TeachingStrategy;
  }
): TeachingBlock[] {
  const valid: TeachingBlock[] = [];
  let hasInteractive = false;
  for (const item of rawBlocks) {
    if (!item || typeof item !== "object") continue;
    const normalized = normalizeRawBlock(item as Record<string, unknown>);
    const parsed = TeachingBlockSchema.safeParse(normalized);
    if (parsed.success) {
      if (
        parsed.data.type === "diagram" &&
        (!parsed.data.nodes || parsed.data.nodes.length === 0) &&
        !parsed.data.mermaid?.trim()
      ) {
        continue;
      }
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
    if (ensureInteractive.strategy === "feynman_teachback") {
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
  return /^(懂了|懂啦|明白了|知道了|会了|清楚了|这个清楚了|大概懂了|好的|ok|okay|嗯|嗯嗯|明白|了解)[！!。.~～]*$/i.test(
    trimmed
  );
}

function isMetaControlRequestHeuristic(message: string): boolean {
  const trimmed = message.trim();
  if (trimmed.length > 40) return false;
  return (
    /^(请)?(出|来)(一道|个|几道).*(测验|题|考考我|检验)/.test(trimmed) ||
    /^(这里)?(还)?(不太懂|没太懂|没听懂).*(换|再讲|例子)/.test(trimmed) ||
    /^(我理解了|明白了|懂了)[，,。！!]*(请)?(继续下一步|继续|给我一个检验题)/.test(
      trimmed
    ) ||
    /^(继续下一步|换种讲法|换个例子讲|出题考考我)[。！!]*$/.test(trimmed)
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
      isFrameworkOverview: !node.parentNodeId,
      lessonOrderIndex: node.orderIndex,
      learnerName: profile.name,
      learnerIdentity: profile.identity,
      learnerBackgroundBio: profile.backgroundBio,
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

    const trimmedMessage = input.message.trim();
    const isChoiceAnswer =
      (input.selectedChoiceIds?.length ?? 0) > 0 ||
      trimmedMessage.startsWith("我的选择：");
    const isMetaControl =
      !isChoiceAnswer && isMetaControlRequestHeuristic(trimmedMessage);
    // Only treat short, non-substantive replies as oral-only claims; never penalize
    // quiz choices, meta control requests, or substantive explanations (>= 16 chars).
    const oralOnly =
      !isChoiceAnswer &&
      !isMetaControl &&
      trimmedMessage.length < 16 &&
      (isOralClaimOnlyHeuristic(trimmedMessage) ||
        Boolean(llmResult.evaluation.isOralClaimOnly));

    const evalForStateMachine: DampTurnEvaluation = {
      score: oralOnly ? Math.min(55, llmResult.evaluation.score) : llmResult.evaluation.score,
      isCorrect: oralOnly ? false : llmResult.evaluation.isCorrect,
      isOralClaimOnly: oralOnly,
      isMetaControlRequest: isMetaControl,
      missingPrerequisiteTitle: llmResult.evaluation.missingPrerequisiteTitle,
      passedExplainCheck:
        !oralOnly &&
        !isMetaControl &&
        (Boolean(llmResult.evaluation.passedExplainCheck) ||
          llmResult.evaluation.dimension === "EXPLAIN" ||
          llmResult.evaluation.dimension === "TRANSFER"),
    };

    const transition = transitionDampState(
      {
        mode: session.mode,
        isFrameworkOverview: !session.node.parentNodeId,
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

    // Record structured evidence (skip for meta control requests like "出题考考我")
    if (!isMetaControl) {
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
    }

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
    const current = await this.prisma.knowledgeNode.findFirst({
      where: { id: currentNodeId, goalId },
      select: { orderIndex: true },
    });
    if (!current) return null;

    const nextNode = await this.prisma.knowledgeNode.findFirst({
      where: {
        goalId,
        orderIndex: { gt: current.orderIndex },
        status: { in: ["NOT_STARTED", "IN_PROGRESS", "NEEDS_REVIEW"] },
      },
      orderBy: [{ orderIndex: "asc" }],
      select: { id: true },
    });
    return nextNode?.id ?? null;
  }

  private async generateOpeningBlocks(input: {
    accountId: string;
    isFrameworkOverview: boolean;
    lessonOrderIndex?: number;
    learnerName: string;
    learnerIdentity?: string | null;
    learnerBackgroundBio?: string | null;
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
    try {
      const cardDiversity = buildCardDiversityPlan({
        turns: [],
        dampStage: input.dampStage,
        activeStrategy: input.activeStrategy,
        isFrameworkOverview: input.isFrameworkOverview,
        lessonOrderIndex: input.lessonOrderIndex,
      });

      const systemPrompt = assembleSystemPrompt({
        isFrameworkOverview: input.isFrameworkOverview,
        learnerName: input.learnerName,
        learnerIdentity: input.learnerIdentity,
        learnerBackgroundBio: input.learnerBackgroundBio,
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
        cardDiversity,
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
            : input.isFrameworkOverview
              ? `请为「${input.nodeTitle}」生成微课堂开场：课前已完成摸底，请不要再摸底提问，直接用通俗清晰的结构讲清 1）它是什么、解决什么问题（干什么的）；2）最核心的 2~3 个要点与直觉类比；3）它在「${input.goalTitle}」中的作用与边界（不要机械提及“框架/模块”等元术语），最后配 1 个基于刚讲内容的轻量直觉确认题。`
              : `请为细化深挖章节「${input.nodeTitle}」生成微课堂开场：课前已完成摸底，请不要重复基础摸底，直接切入本节核心机制、关键原理或实战难点的结构化讲解，最后配 1 个聚焦当前机制的轻量思考确认题。`,
        review: {
          scene: "classroom_opening",
          contextSummary: `课程：${input.goalTitle}；当前课时：${input.nodeTitle}（${input.nodeSummary}）；阶段：${input.dampStage}`,
          blockedCardTypes: cardDiversity.cooldownTypes,
          preferredCardTypes: [
            ...cardDiversity.recommendedContent,
            ...(cardDiversity.recommendedInteractive
              ? [cardDiversity.recommendedInteractive]
              : []),
          ],
        },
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

    return [
      {
        id: `blk_${randomUUID().slice(0, 8)}`,
        type: "explanation",
        title:
          input.mode === "QUICK_REVIEW"
            ? `3 分钟间隔复习：${input.nodeTitle}`
            : `微课堂启动：${input.nodeTitle}`,
        markdown: `${input.nodeSummary}\n\n本节我们先抓住它的核心用途与关键要点，再通过一个轻量小问题确认直觉。`,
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
      profile: {
        name: string;
        ageBand: AgeBand;
        identity: string | null;
        backgroundBio: string | null;
      };
      goal: { title: string; diagnosticContext: string | null };
      node: { title: string; summary: string; parentNodeId: string | null };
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
    try {
      const cardDiversity = buildCardDiversityPlan({
        turns: input.session.turns,
        dampStage: input.session.dampStage,
        activeStrategy: input.session.activeStrategy as TeachingStrategy,
        isFrameworkOverview: !input.session.node.parentNodeId,
        learnerMessage: input.learnerMessage,
      });

      const systemPrompt = assembleSystemPrompt({
        isFrameworkOverview: !input.session.node.parentNodeId,
        learnerName: input.session.profile.name,
        learnerIdentity: input.session.profile.identity,
        learnerBackgroundBio: input.session.profile.backgroundBio,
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
        cardDiversity,
        habit: input.habit,
      });

      const turns = input.session.turns;
      const selectedTurns =
        turns.length <= 24 ? turns : [turns[0], ...turns.slice(-23)];
      const historyText = selectedTurns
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
        review: {
          scene: "classroom_turn",
          contextSummary: `课程：${input.session.goal.title}；当前课时：${input.session.node.title}；阶段：${input.session.dampStage}；学习者刚刚说：${input.learnerMessage.slice(0, 160)}`,
          blockedCardTypes: cardDiversity.cooldownTypes,
          preferredCardTypes: [
            ...cardDiversity.recommendedContent,
            ...(cardDiversity.recommendedInteractive
              ? [cardDiversity.recommendedInteractive]
              : []),
          ],
          explicitDiagramRequested: cardDiversity.explicitDiagramRequested,
        },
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
        input.habit.interestAnchors[0] || "日常消费决策"
      );
    }
  }

  private buildFallbackTurn(
    nodeTitle: string,
    nodeSummary: string,
    stage: DampStage,
    learnerMessage: string,
    anchor: string
  ) {
    const oralOnly = isOralClaimOnlyHeuristic(learnerMessage);
    const hasSubstantiveAnswer = !oralOnly && learnerMessage.length >= 8;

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
