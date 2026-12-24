import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import type {
  CreateGoalRequest,
  DiagnoseCourseRequest,
  DiagnoseCourseResponse,
  KnowledgeEdgeDto,
  KnowledgeNodeDto,
  LearningGoalSummaryDto,
  LearningGraphDto,
  RegenerateGoalRequest,
  TopicRecommendationDto,
  TopicRecommendationsResponse,
} from "@studyos/protocol";
import type { EdgeType } from "@studyos/database";
import { PrismaService } from "../../prisma/prisma.service";
import { AiGatewayService } from "../ai/ai-gateway.service";
import { filterAndMergeRecommendations } from "./topic-recommendations";

interface DesignedCoursePayload {
  objective?: string;
  targetLevel?: string;
  lessons: Array<{
    key: string;
    title: string;
    summary: string; // 这节课具体学什么、学完能做到什么
    difficulty?: number;
  }>;
  overviewLinks: Array<{
    from: string;
    to: string;
    type?: "PREREQUISITE" | "RELATED";
    label?: string;
  }>;
}

@Injectable()
export class GoalsService {
  private readonly logger = new Logger(GoalsService.name);
  private readonly recommendationCache = new Map<
    string,
    {
      expiresAt: number;
      fingerprint: string;
      value: TopicRecommendationsResponse;
    }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiGatewayService
  ) {}

  async getTopicRecommendations(
    accountId: string,
    profileId: string
  ): Promise<TopicRecommendationsResponse> {
    const [profile, goals] = await Promise.all([
      this.prisma.learnerProfile.findUnique({
        where: { id: profileId },
        select: {
          id: true,
          ageBand: true,
          identity: true,
          backgroundBio: true,
          habitProfile: {
            select: { interestAnchorsJson: true },
          },
        },
      }),
      this.prisma.learningGoal.findMany({
        where: { profileId },
        select: {
          title: true,
          nodes: {
            select: { title: true, status: true },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const goalTitles = goals.map((g) => g.title);
    const nodeTitles = goals.flatMap((g) => g.nodes.map((n) => n.title));
    const historyTitles = [...goalTitles, ...nodeTitles];
    const today = new Date().toISOString().slice(0, 10);
    const fingerprint = `${today}|${goalTitles.length}|${nodeTitles.length}|${goalTitles
      .slice(0, 20)
      .join(",")}`;

    const cached = this.recommendationCache.get(profileId);
    if (
      cached &&
      cached.fingerprint === fingerprint &&
      cached.expiresAt > Date.now()
    ) {
      return cached.value;
    }

    let aiTopics: TopicRecommendationDto[] = [];
    let source: "ai" | "curated" = "curated";

    try {
      const currentMonth = today.slice(0, 7);
      const interestAnchors = Array.isArray(
        profile?.habitProfile?.interestAnchorsJson
      )
        ? (profile.habitProfile.interestAnchorsJson as string[])
            .filter((x) => typeof x === "string" && x.trim())
            .slice(0, 6)
        : [];
      const historyPreview = Array.from(
        new Set([...goalTitles, ...nodeTitles.slice(0, 25)])
      ).slice(0, 40);

      const { data } = await this.ai.chatJson<{
        topics?: Array<{
          topic?: string;
          category?: string;
          reason?: string;
        }>;
      }>({
        accountId,
        tier: "fast",
        temperature: 0.85,
        fastInteractive: true,
        skipQuota: true,
        timeoutMs: 8000,
        systemPrompt: [
          "你是 StudyOS 的热门知识发现编辑。请为用户推荐 8 到 10 个最近比较热门、值得系统学习的知识领域或高价值核心知识点，将用于首页输入框的动态 placeholder 推荐。",
          "核心要求：",
          "1. 结合当下时间与近年持续热门的前沿科技、AI、芯片硬科技、宏观经济与金融、商业策略、生命科学、心理学与思维模型等多元领域，保持跨领域多样性，不要全部扎堆在同一个学科。",
          "2. 【严禁重复】绝对不要推荐用户学习记录中已经存在、或与已有学习记录高度重合/仅换个说法的主题。",
          "3. 每个主题名称要精炼、具体、有吸引力，长度控制在 4~14 个字以内，适合直接放在输入框提示词中（例如「AI Agent 架构」「稳定币与跨境支付」「具身智能机器人」「GLP-1 代谢机制」）。",
          "4. 如果学习者画像为儿童或青少年（CHILD/TEEN），请调整为适合该年龄段的趣味科普与热门知识；否则面向成年人输出硬核有深度的话题。",
          '严格返回 JSON：{ "topics": [{ "topic": "主题名", "category": "2-4字分类" }] }',
        ].join("\n"),
        userPrompt: [
          `当前时间：${currentMonth}`,
          `学习者年龄段：${profile?.ageBand ?? "ADULT"}`,
          profile?.identity ? `学习者身份：${profile.identity}` : "",
          interestAnchors.length > 0
            ? `兴趣锚点（可适度延伸，但仍需保持视野广度）：${interestAnchors.join("、")}`
            : "",
          historyPreview.length > 0
            ? `用户已有学习记录（必须避开，不要推荐这些或高度相似主题）：${historyPreview.join("、")}`
            : "用户暂无学习记录。",
        ]
          .filter(Boolean)
          .join("\n"),
      });

      const parsedTopics = Array.isArray(data?.topics)
        ? data.topics
            .filter((item): item is { topic: string; category?: string; reason?: string } =>
              Boolean(item && typeof item.topic === "string")
            )
            .map((item) => ({
              topic: item.topic,
              category: item.category,
              reason: item.reason,
            }))
        : [];

      if (parsedTopics.length > 0) {
        aiTopics = parsedTopics;
        source = "ai";
      }
    } catch (err) {
      this.logger.debug(
        `Topic recommendations falling back to curated pool: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }

    const topics = filterAndMergeRecommendations({
      aiTopics,
      historyTitles,
      targetCount: 8,
      seed: `${today}:${profileId}:${goalTitles.length}`,
    });

    const response: TopicRecommendationsResponse = {
      topics,
      source: aiTopics.length > 0 ? source : "curated",
      generatedAt: new Date().toISOString(),
    };

    // Cache for 30 minutes (or 5 minutes if curated fallback so AI can take over once configured)
    const ttlMs = response.source === "ai" ? 30 * 60_000 : 5 * 60_000;
    this.recommendationCache.set(profileId, {
      expiresAt: Date.now() + ttlMs,
      fingerprint,
      value: response,
    });

    return response;
  }

  async listGoals(profileId: string): Promise<LearningGoalSummaryDto[]> {
    const goals = await this.prisma.learningGoal.findMany({
      where: { profileId },
      include: { nodes: { select: { status: true, lastStudiedAt: true } } },
      orderBy: { createdAt: "desc" },
    });

    return goals
      .sort((a, b) => {
        const aLastStudiedAt = a.nodes.reduce<Date | null>(
          (latest, node) =>
            node.lastStudiedAt && (!latest || node.lastStudiedAt > latest)
              ? node.lastStudiedAt
              : latest,
          null
        );
        const bLastStudiedAt = b.nodes.reduce<Date | null>(
          (latest, node) =>
            node.lastStudiedAt && (!latest || node.lastStudiedAt > latest)
              ? node.lastStudiedAt
              : latest,
          null
        );

        if (!aLastStudiedAt) return bLastStudiedAt ? 1 : 0;
        if (!bLastStudiedAt) return -1;
        return bLastStudiedAt.getTime() - aLastStudiedAt.getTime();
      })
      .map((g) => this.toGoalSummary(g));
  }

  private sanitizeExtractedProfileField(
    raw: string | null | undefined,
    maxLen: number
  ): string | null {
    const trimmed = raw?.trim();
    if (!trimmed) return null;
    if (/^(跳过|暂不填写|不想说|保密|无|暂无|没有|null|none)$/i.test(trimmed)) {
      return null;
    }
    return trimmed.slice(0, maxLen);
  }

  async diagnoseCourse(
    accountId: string,
    profileId: string,
    input: DiagnoseCourseRequest
  ): Promise<DiagnoseCourseResponse> {
    const profile = await this.prisma.learnerProfile.findUniqueOrThrow({
      where: { id: profileId },
      select: { id: true, name: true, identity: true, backgroundBio: true },
    });
    const hasIdentity = Boolean(profile.identity?.trim());
    const learnerTurns = input.history.filter((h) => h.role === "learner").length;
    // 未填身份时允许最多 3 轮（摸底基础 + 顺手引导填身份），已填时保持最多 2 轮
    const mustFinishNow = hasIdentity ? learnerTurns >= 2 : learnerTurns >= 3;

    try {
      const { data } = await this.ai.chatJson<{
        readyToDesign?: boolean;
        tutorMessage?: string;
        quickChoices?: string[];
        foundationSummary?: string | null;
        isWeakFoundation?: boolean;
        teachingStyleDirective?: string | null;
        extractedIdentity?: string | null;
        extractedBackgroundBio?: string | null;
      }>({
        accountId,
        tier: "fast",
        temperature: 0.4,
        fastInteractive: true,
        systemPrompt: [
          "你是 StudyOS 的课前摸底导师。StudyOS 默认帮助成年人快速建立陌生领域的「大而全核心知识框架」，不一开始陷入繁琐细节（细节留待后续章节细化）。",
          "你的目标是在简短轻松的对话内摸清学习者对该领域的熟悉程度与关注视角，以便定制最合适的全景框架与讲解风格。",
          "不要让用户选「初级/中级/高级」这种冷冰冰的档位，而是用自然、直击要害的问题来聊，并提供 3~4 个快捷回复选项（用户也可以自己打字）。",
          "【核心原则】如果从对话中判断用户对该领域完全陌生或基础较薄弱，必须在 teachingStyleDirective 中明确要求：全程尽量使用口语化、生活化的表达与熟悉行业类比，先建立全局直觉和模块边界，严禁一上来堆砌晦涩术语和复杂公式。",
          hasIdentity
            ? `【已知学习者资料】该学习者已填写身份/背景：${profile.identity}${profile.backgroundBio ? `（${profile.backgroundBio}）` : ""}。请勿重复询问职业或身份，直接结合该视角自然摸底课程基础即可。`
            : "【引导补充身份资料】当前学习者尚未填写「身份/职业或专业背景」。为了让后续课程里的例子和类比更贴近对方日常，请在摸底对话中自然顺嘴问 1 次（例如在问完课程基础后顺带问一句：“顺便问一下，你平时做什么工作或学什么专业？告诉我后，后面举例子会更贴近你的日常场景，也可以直接跳过～”），并提供 3~4 个常见快捷选项（如“软件/互联网开发”“产品/运营/设计”“在校学生”“暂不填写，直接跳过”）。若用户已在对话中透露了身份或明确选择跳过，请勿再追问。",
          "【身份提取】只要用户在对话中提到了自己的身份/职业/专业（如“前端开发”“大三金融专业”“餐饮店主”），请在 extractedIdentity 中提炼为简短称呼（≤30字）；如果顺带提到了具体工作/学习场景或偏好，可在 extractedBackgroundBio 中精炼总结（≤120字）；若用户未提及或选择跳过，必须填 null。",
          mustFinishNow
            ? `当前已经聊完 ${learnerTurns} 轮，你【必须】把 readyToDesign 设为 true，并给出 foundationSummary 和 teachingStyleDirective。`
            : hasIdentity
              ? "如果第 1 轮回答已经非常明确（例如明确说明完全零基础或已有背景），也可以直接把 readyToDesign 设为 true；否则最多再追问 1 个聚焦视角的问题。"
              : "如果用户已经既说清了课程基础，又提供了身份（或明确跳过），就可以把 readyToDesign 设为 true；如果还没问过身份，请先温和顺带问一句身份再结束摸底。",
          '严格返回 JSON：{ "readyToDesign": true/false, "tutorMessage": "发给用户的简短自然回复（50-100字）", "quickChoices": ["快捷选项1", "快捷选项2", "快捷选项3"], "foundationSummary": "readyToDesign为true时总结学习者基础，否则null", "isWeakFoundation": true/false, "teachingStyleDirective": "readyToDesign为true时写给框架设计和课堂导师的教学风格指令，否则null", "extractedIdentity": "从对话中提取的学习者简短身份/职业/专业，未提及或跳过则null", "extractedBackgroundBio": "从对话中提取的一句话背景补充，无则null" }',
        ].join("\n"),
        userPrompt: [
          `学习者昵称：${profile.name}`,
          profile.identity ? `已知身份/职业：${profile.identity}` : "已知身份/职业：暂未填写",
          profile.backgroundBio ? `已知背景补充：${profile.backgroundBio}` : "",
          `学习者想学的主题：${input.title}`,
          input.objective ? `补充目标：${input.objective}` : "",
          input.history.length > 0
            ? `已进行的摸底对话：\n${input.history
                .map((h) => `${h.role === "tutor" ? "导师" : "学习者"}：${h.text}`)
                .join("\n")}`
            : "这是开场第 1 问，请向学习者打个招呼并提出第 1 个摸底问题。",
        ]
          .filter(Boolean)
          .join("\n"),
        review: {
          scene: "course_diagnose",
          contextSummary: `课前摸底主题：${input.title}${input.objective ? `；目标：${input.objective}` : ""}；已进行 ${learnerTurns} 轮；是否已填身份：${hasIdentity ? "是" : "否"}`,
        },
      });

      const lastTutorMsg = [...input.history]
        .reverse()
        .find((h) => h.role === "tutor");
      const lastLearnerMsg = [...input.history]
        .reverse()
        .find((h) => h.role === "learner");
      const lastTurnAskedIdentity = Boolean(
        lastTutorMsg && /职业|专业|身份|做什么工作/.test(lastTutorMsg.text)
      );

      let profileUpdated: { identity: string | null; backgroundBio: string | null } | null =
        null;
      let extractedIdentity = this.sanitizeExtractedProfileField(
        data.extractedIdentity,
        60
      );
      if (!extractedIdentity && !hasIdentity && lastTurnAskedIdentity && lastLearnerMsg) {
        extractedIdentity = this.sanitizeExtractedProfileField(
          lastLearnerMsg.text.replace(/暂不填写[，,]?跳过/, ""),
          60
        );
      }
      const extractedBio = this.sanitizeExtractedProfileField(
        data.extractedBackgroundBio,
        200
      );
      if (
        (extractedIdentity && extractedIdentity !== profile.identity) ||
        (extractedBio && extractedBio !== profile.backgroundBio)
      ) {
        const nextIdentity = extractedIdentity ?? profile.identity ?? null;
        const nextBio = extractedBio ?? profile.backgroundBio ?? null;
        await this.prisma.learnerProfile.update({
          where: { id: profileId },
          data: {
            identity: nextIdentity,
            backgroundBio: nextBio,
          },
        });
        profileUpdated = {
          identity: nextIdentity,
          backgroundBio: nextBio,
        };
      }

      const alreadyAskedIdentity = input.history.some(
        (h) =>
          h.role === "tutor" &&
          /职业|专业|身份|做什么工作/.test(h.text)
      );
      const userSkippedIdentity = input.history.some(
        (h) =>
          h.role === "learner" &&
          /跳过|暂不填写|不想说|保密/.test(h.text)
      );

      // 兜底：如果用户还没填身份、本轮也没提取到、且此前还没问过，强制引导问一次（不依赖 LLM 自觉）
      const needForceAskIdentity =
        !hasIdentity &&
        !profileUpdated?.identity &&
        !alreadyAskedIdentity &&
        !userSkippedIdentity &&
        learnerTurns >= 1;

      const llmReady = mustFinishNow ? true : Boolean(data.readyToDesign);
      if (needForceAskIdentity && llmReady) {
        return {
          readyToDesign: false,
          tutorMessage:
            "了解你的基础啦！顺便问一下，你平时主要做什么工作或学什么专业？告诉我后，后面课程里举例子会更贴近你的日常场景（也可以直接跳过）。",
          quickChoices: [
            "软件 / 互联网开发",
            "产品 / 运营 / 设计",
            "在校学生",
            "暂不填写，跳过",
          ],
          diagnosticContext: null,
          foundationSummary: null,
          profileUpdated: null,
        };
      }

      const ready = llmReady;
      const foundationSummary = data.foundationSummary?.trim() || null;
      let directive = data.teachingStyleDirective?.trim() || "";
      if (ready && data.isWeakFoundation && !/口语化|生活化/.test(directive)) {
        directive =
          `${directive} 用户基础较薄弱：全程尽量使用口语化、生活化的表达与日常比喻，避免晦涩术语和复杂公式堆砌；涉及公式必须先讲直觉再逐符号白话拆解。`.trim();
      }
      const diagnosticContext = ready
        ? [
            foundationSummary ? `学习者基础：${foundationSummary}` : "",
            directive ? `教学风格要求：${directive}` : "",
          ]
            .filter(Boolean)
            .join("\n") || null
        : null;

      return {
        readyToDesign: ready,
        tutorMessage:
          data.tutorMessage?.trim() ||
          (ready
            ? `摸底完成！我已经了解你的基础，马上为你量身定制「${input.title}」专属课程。`
            : `在开始「${input.title}」之前，先花 1 分钟聊两句：你之前接触过这个领域吗？`),
        quickChoices: ready
          ? []
          : Array.isArray(data.quickChoices)
            ? data.quickChoices.slice(0, 4).map(String)
            : [],
        diagnosticContext,
        foundationSummary,
        profileUpdated,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== "DEMO_MODE_NO_API_KEY") {
        this.logger.error(`Course diagnose LLM error for "${input.title}": ${msg}`);
        throw new BadRequestException(`AI 模型调用失败：${msg}`);
      }
      // Demo mode fallback
      if (learnerTurns === 0) {
        return {
          readyToDesign: false,
          tutorMessage: `欢迎开始「${input.title}」！先花半分钟了解一下你的现状：你之前接触过这方面的内容吗？`,
          quickChoices: [
            "完全零基础，从头开始",
            "以前学过一点，但基本忘光了",
            "有一定基础，想系统进阶",
          ],
          diagnosticContext: null,
          foundationSummary: null,
          profileUpdated: null,
        };
      }
      if (!hasIdentity && learnerTurns === 1) {
        return {
          readyToDesign: false,
          tutorMessage:
            "收到！顺便问一下，你平时主要做什么工作或学什么专业？告诉我后，后面举例子会更贴近你的日常场景（也可以直接跳过）。",
          quickChoices: [
            "软件 / 互联网开发",
            "产品 / 运营 / 设计",
            "在校学生",
            "暂不填写，跳过",
          ],
          diagnosticContext: null,
          foundationSummary: null,
          profileUpdated: null,
        };
      }

      let profileUpdated: { identity: string | null; backgroundBio: string | null } | null =
        null;
      if (!hasIdentity && learnerTurns >= 2) {
        const identityMsg = input.history[input.history.length - 1]?.text ?? "";
        const cleanedIdentity = this.sanitizeExtractedProfileField(
          identityMsg.replace(/暂不填写[，,]?跳过/, ""),
          60
        );
        if (cleanedIdentity) {
          await this.prisma.learnerProfile.update({
            where: { id: profileId },
            data: { identity: cleanedIdentity },
          });
          profileUpdated = {
            identity: cleanedIdentity,
            backgroundBio: profile.backgroundBio ?? null,
          };
        }
      }

      const firstLearnerMsg =
        input.history.find((h) => h.role === "learner")?.text ?? "";
      const weak = /零基础|忘光|没接触|薄弱|不太懂/.test(firstLearnerMsg);
      return {
        readyToDesign: true,
        tutorMessage: weak
          ? `收到！我会从最生活化、最口语化的直觉带你入门「${input.title}」，绝不让你被公式劝退，马上开课！`
          : `了解！我会结合你的基础为你定制节奏更紧凑的「${input.title}」课程，马上开课！`,
        quickChoices: [],
        foundationSummary: weak ? "基础较薄弱/零基础" : "具备一定基础",
        diagnosticContext: weak
          ? "学习者基础：零基础或基础较薄弱。\n教学风格要求：全程尽量使用口语化、生活化的表达与日常案例，避免一上来抛复杂公式和晦涩术语。"
          : "学习者基础：有一定基础。\n教学风格要求：跳过纯扫盲，直击核心机制与真实案例。",
        profileUpdated,
      };
    }
  }

  async createGoal(
    accountId: string,
    profileId: string,
    input: CreateGoalRequest
  ): Promise<LearningGraphDto> {
    const profile = await this.prisma.learnerProfile.findUniqueOrThrow({
      where: { id: profileId },
      select: { id: true, identity: true, backgroundBio: true },
    });

    // Cross-goal lightweight reuse: read learner's previously mastered nodes
    const priorMastered = await this.prisma.knowledgeNode.findMany({
      where: {
        goal: { profileId },
        status: { in: ["MASTERED", "SKIPPED"] },
      },
      select: { title: true },
      take: 20,
    });
    const priorMasteredTitles = priorMastered.map((n) => n.title);

    const generated = await this.designCourseSyllabus({
      accountId,
      title: input.title.trim(),
      objective: input.objective?.trim(),
      targetLevel: input.targetLevel?.trim(),
      diagnosticContext: input.diagnosticContext?.trim(),
      learnerIdentity: profile.identity,
      learnerBackgroundBio: profile.backgroundBio,
      priorMasteredTitles,
    });

    const createdGoal = await this.prisma.$transaction(async (tx) => {
      const goal = await tx.learningGoal.create({
        data: {
          profileId,
          title: input.title.trim(),
          objective:
            input.objective?.trim() ||
            generated.objective ||
            `系统掌握「${input.title.trim()}」的核心脉络与关键边界，快速看清领域全貌`,
          targetLevel:
            input.targetLevel?.trim() ||
            generated.targetLevel ||
            "听懂核心概念与行话，理清关键逻辑并知道如何按需深挖",
          diagnosticContext: input.diagnosticContext?.trim() || null,
        },
      });

      const keyToNodeId = new Map<string, string>();
      const nodes: KnowledgeNodeDto[] = [];

      for (let i = 0; i < generated.lessons.length; i++) {
        const raw = generated.lessons[i];
        const node = await tx.knowledgeNode.create({
          data: {
            goalId: goal.id,
            title: raw.title.slice(0, 60),
            summary: raw.summary.slice(0, 240),
            difficulty: Math.max(1, Math.min(5, Math.round(raw.difficulty ?? 1 + Math.floor(i / 3)))),
            orderIndex: i,
          },
        });
        keyToNodeId.set(raw.key, node.id);
        nodes.push(this.toNodeDto(node));
      }

      const edges: KnowledgeEdgeDto[] = [];
      const edgeDedup = new Set<string>();
      for (const rawEdge of generated.overviewLinks) {
        const sourceId = keyToNodeId.get(rawEdge.from);
        const targetId = keyToNodeId.get(rawEdge.to);
        if (!sourceId || !targetId || sourceId === targetId) continue;
        const edgeType: EdgeType =
          rawEdge.type === "RELATED" ? "RELATED" : "PREREQUISITE";
        const dedupKey = `${sourceId}:${targetId}:${edgeType}`;
        if (edgeDedup.has(dedupKey)) continue;
        edgeDedup.add(dedupKey);

        const edge = await tx.knowledgeEdge.create({
          data: {
            goalId: goal.id,
            sourceNodeId: sourceId,
            targetNodeId: targetId,
            edgeType,
            label: rawEdge.label?.slice(0, 24) ?? null,
          },
        });
        edges.push(this.toEdgeDto(edge));
      }

      return { goal, nodes, edges };
    });

    this.recommendationCache.delete(profileId);

    return {
      goal: {
        id: createdGoal.goal.id,
        profileId: createdGoal.goal.profileId,
        title: createdGoal.goal.title,
        objective: createdGoal.goal.objective,
        targetLevel: createdGoal.goal.targetLevel,
        status: createdGoal.goal.status,
        totalNodes: createdGoal.nodes.length,
        masteredNodes: 0,
        inProgressNodes: 0,
        needsReviewNodes: 0,
        createdAt: createdGoal.goal.createdAt.toISOString(),
        lastStudiedAt: null,
      },
      nodes: createdGoal.nodes,
      edges: createdGoal.edges,
      priorMasteredHints: priorMasteredTitles.slice(0, 6),
    };
  }

  async regenerateGoal(
    accountId: string,
    profileId: string,
    goalId: string,
    input: RegenerateGoalRequest = {}
  ): Promise<LearningGraphDto> {
    const goal = await this.prisma.learningGoal.findFirst({
      where: { id: goalId, profileId },
      include: {
        nodes: { orderBy: { orderIndex: "asc" } },
      },
    });
    if (!goal) {
      throw new NotFoundException("学习目标不存在");
    }

    const priorMastered = await this.prisma.knowledgeNode.findMany({
      where: {
        goal: { profileId, id: { not: goalId } },
        status: { in: ["MASTERED", "SKIPPED"] },
      },
      select: { title: true },
      take: 20,
    });
    const priorMasteredTitles = priorMastered.map((n) => n.title);
    const previousLessonTitles = goal.nodes
      .filter((n) => !n.parentNodeId)
      .map((n) => n.title);

    const profile = await this.prisma.learnerProfile.findUnique({
      where: { id: profileId },
      select: { identity: true, backgroundBio: true },
    });

    // Generate & review the new syllabus BEFORE touching existing DB records
    const generated = await this.designCourseSyllabus({
      accountId,
      title: goal.title,
      objective: goal.objective,
      targetLevel: goal.targetLevel,
      diagnosticContext: goal.diagnosticContext ?? undefined,
      learnerIdentity: profile?.identity,
      learnerBackgroundBio: profile?.backgroundBio,
      priorMasteredTitles,
      previousLessonTitles,
      regenerateFeedback: input.feedback?.trim() || undefined,
    });

    await this.prisma.$transaction(async (tx) => {
      // Clear old sessions (cascades turns/events/evidences), edges, and nodes
      await tx.classroomSession.deleteMany({ where: { goalId: goal.id } });
      await tx.knowledgeEdge.deleteMany({ where: { goalId: goal.id } });
      await tx.knowledgeNode.deleteMany({ where: { goalId: goal.id } });

      await tx.learningGoal.update({
        where: { id: goal.id },
        data: {
          objective: generated.objective?.trim() || goal.objective,
          targetLevel: generated.targetLevel?.trim() || goal.targetLevel,
          status: "ACTIVE",
        },
      });

      const keyToNodeId = new Map<string, string>();
      for (let i = 0; i < generated.lessons.length; i++) {
        const raw = generated.lessons[i];
        const node = await tx.knowledgeNode.create({
          data: {
            goalId: goal.id,
            title: raw.title.slice(0, 60),
            summary: raw.summary.slice(0, 240),
            difficulty: Math.max(
              1,
              Math.min(5, Math.round(raw.difficulty ?? 1 + Math.floor(i / 3)))
            ),
            orderIndex: i,
          },
        });
        keyToNodeId.set(raw.key, node.id);
      }

      const edgeDedup = new Set<string>();
      for (const rawEdge of generated.overviewLinks) {
        const sourceId = keyToNodeId.get(rawEdge.from);
        const targetId = keyToNodeId.get(rawEdge.to);
        if (!sourceId || !targetId || sourceId === targetId) continue;
        const edgeType: EdgeType =
          rawEdge.type === "RELATED" ? "RELATED" : "PREREQUISITE";
        const dedupKey = `${sourceId}:${targetId}:${edgeType}`;
        if (edgeDedup.has(dedupKey)) continue;
        edgeDedup.add(dedupKey);

        await tx.knowledgeEdge.create({
          data: {
            goalId: goal.id,
            sourceNodeId: sourceId,
            targetNodeId: targetId,
            edgeType,
            label: rawEdge.label?.slice(0, 24) ?? null,
          },
        });
      }
    });

    return this.getGraph(profileId, goalId);
  }

  async getGraph(profileId: string, goalId: string): Promise<LearningGraphDto> {
    const goal = await this.prisma.learningGoal.findFirst({
      where: { id: goalId, profileId },
      include: {
        nodes: {
          orderBy: { orderIndex: "asc" },
          include: {
            sessions: {
              where: { status: "COMPLETED" },
              orderBy: { completedAt: "desc" },
              take: 1,
              select: { id: true },
            },
          },
        },
        edges: true,
      },
    });
    if (!goal) {
      throw new NotFoundException("学习目标不存在");
    }

    const priorMastered = await this.prisma.knowledgeNode.findMany({
      where: {
        goal: { profileId, id: { not: goalId } },
        status: { in: ["MASTERED", "SKIPPED"] },
      },
      select: { title: true },
      take: 6,
    });

    const orderedNodes = this.sortNodesInTreeOrder(goal.nodes);

    return {
      goal: this.toGoalSummary(goal),
      nodes: orderedNodes.map((n) => this.toNodeDto(n)),
      edges: goal.edges.map((e) => this.toEdgeDto(e)),
      priorMasteredHints: priorMastered.map((n) => n.title),
    };
  }

  async skipNode(
    profileId: string,
    goalId: string,
    nodeId: string
  ): Promise<KnowledgeNodeDto> {
    const node = await this.prisma.knowledgeNode.findFirst({
      where: { id: nodeId, goalId, goal: { profileId } },
    });
    if (!node) {
      throw new NotFoundException("知识节点不存在");
    }

    const updated = await this.prisma.knowledgeNode.update({
      where: { id: nodeId },
      data: {
        status: "SKIPPED",
        masteryScore: Math.max(85, node.masteryScore),
        confidence: Math.max(0.7, node.confidence),
      },
    });

    return this.toNodeDto(updated);
  }

  async expandNode(
    accountId: string,
    profileId: string,
    goalId: string,
    nodeId: string
  ): Promise<LearningGraphDto> {
    const goal = await this.prisma.learningGoal.findFirst({
      where: { id: goalId, profileId },
      include: { nodes: true, profile: true },
    });
    if (!goal) {
      throw new NotFoundException("学习目标不存在");
    }

    const parent = goal.nodes.find((n) => n.id === nodeId);
    if (!parent) {
      throw new NotFoundException("知识节点不存在");
    }

    // Guardrail 1: prevent duplicate expansion on the same node
    const alreadyExpanded = goal.nodes.some((n) => n.parentNodeId === parent.id);
    if (alreadyExpanded) {
      throw new BadRequestException("该知识点已经拆分过了，无需重复拆分");
    }

    // Guardrail 2: max depth = 2 (root=0 -> child=1 -> grandchild=2)
    const nodeMap = new Map(goal.nodes.map((n) => [n.id, n]));
    let depth = 0;
    let cursor = parent.parentNodeId;
    while (cursor && depth < 10) {
      depth += 1;
      cursor = nodeMap.get(cursor)?.parentNodeId ?? null;
    }
    if (depth >= 2) {
      throw new BadRequestException("已经是最细粒度知识点，不能再继续拆分");
    }

    // Guardrail 3: max 60 nodes per learning graph so learners can drill down into multiple framework pillars
    if (goal.nodes.length >= 60) {
      throw new BadRequestException(
        "当前知识图谱节点已达上限（60 个），建议先聚焦已展开章节或新建专项主题"
      );
    }

    const subNodes = await this.generateSubNodes({
      accountId,
      goalTitle: goal.title,
      parentTitle: parent.title,
      parentSummary: parent.summary,
    });

    const baseIndex = goal.nodes.length;
    await this.prisma.$transaction(async (tx) => {
      let prevId: string | null = null;
      for (let i = 0; i < subNodes.length; i++) {
        const item = subNodes[i];
        const created = await tx.knowledgeNode.create({
          data: {
            goalId,
            parentNodeId: parent.id,
            title: item.title.slice(0, 60),
            summary: item.summary.slice(0, 240),
            difficulty: Math.min(5, parent.difficulty + (i > 1 ? 1 : 0)),
            orderIndex: baseIndex + i,
          },
        });

        await tx.knowledgeEdge.create({
          data: {
            goalId,
            sourceNodeId: prevId ?? parent.id,
            targetNodeId: created.id,
            edgeType: "PREREQUISITE",
            label: prevId ? "进阶" : "细分",
          },
        });
        prevId = created.id;
      }
    });

    return this.getGraph(profileId, goalId);
  }

  async deleteGoal(
    profileId: string,
    goalId: string
  ): Promise<{ deleted: true }> {
    const goal = await this.prisma.learningGoal.findFirst({
      where: { id: goalId, profileId },
      select: { id: true },
    });
    if (!goal) {
      throw new NotFoundException("课程不存在");
    }

    await this.prisma.learningGoal.delete({ where: { id: goal.id } });
    this.recommendationCache.delete(profileId);
    return { deleted: true };
  }

  async deleteNode(
    profileId: string,
    goalId: string,
    nodeId: string
  ): Promise<LearningGraphDto> {
    const goal = await this.prisma.learningGoal.findFirst({
      where: { id: goalId, profileId },
      include: { nodes: true },
    });
    if (!goal) {
      throw new NotFoundException("学习目标不存在");
    }

    const target = goal.nodes.find((n) => n.id === nodeId);
    if (!target) {
      throw new NotFoundException("课时节点不存在");
    }
    if (!target.parentNodeId) {
      throw new BadRequestException("主干课时不可删除，若已掌握可点击「我已会」跳过");
    }

    // Collect target and all its descendant sub-lessons
    const toDelete = new Set<string>([target.id]);
    let added = true;
    while (added) {
      added = false;
      for (const n of goal.nodes) {
        if (n.parentNodeId && toDelete.has(n.parentNodeId) && !toDelete.has(n.id)) {
          toDelete.add(n.id);
          added = true;
        }
      }
    }

    await this.prisma.knowledgeNode.deleteMany({
      where: { id: { in: Array.from(toDelete) }, goalId },
    });

    return this.getGraph(profileId, goalId);
  }

  private sortNodesInTreeOrder<
    T extends { id: string; parentNodeId: string | null; orderIndex: number },
  >(nodes: T[]): T[] {
    const childrenByParent = new Map<string | null, T[]>();
    for (const node of nodes) {
      const key = node.parentNodeId ?? null;
      const list = childrenByParent.get(key) ?? [];
      list.push(node);
      childrenByParent.set(key, list);
    }
    for (const list of childrenByParent.values()) {
      list.sort((a, b) => a.orderIndex - b.orderIndex);
    }

    const ordered: T[] = [];
    const visited = new Set<string>();
    const visit = (node: T) => {
      if (visited.has(node.id)) return;
      visited.add(node.id);
      ordered.push(node);
      const children = childrenByParent.get(node.id) ?? [];
      for (const child of children) {
        visit(child);
      }
    };

    const roots = childrenByParent.get(null) ?? [];
    for (const root of roots) {
      visit(root);
    }
    // Safety net for any orphan nodes
    for (const node of nodes) {
      if (!visited.has(node.id)) visit(node);
    }
    return ordered;
  }

  private async designCourseSyllabus(input: {
    accountId: string;
    title: string;
    objective?: string;
    targetLevel?: string;
    diagnosticContext?: string;
    learnerIdentity?: string | null;
    learnerBackgroundBio?: string | null;
    priorMasteredTitles: string[];
    previousLessonTitles?: string[];
    regenerateFeedback?: string;
  }): Promise<DesignedCoursePayload> {
    try {
      const { data } = await this.ai.chatJson<DesignedCoursePayload>({
        accountId: input.accountId,
        tier: "strong",
        temperature: 0.35,
        fastInteractive: true,
        systemPrompt: [
          "你是 StudyOS 的资深学科课程架构师。你的核心使命是为一个主题提炼出真正高含金量、直击核心概念的课程大纲——这直接决定学习者后续每一节课的学习质量。",
          "请严格遵循以下大纲设计铁律：",
          "1. 【只抓核心支柱，短时间建立框架】规划 4 到 6 节高密度核心框架课（lessons），帮助学习者在短时间内看清该领域「是干什么的、核心要点是什么、各支柱如何运转」；每节课必须锚定该领域 1~2 个真正不可替代的核心概念、机制或决策权衡（细节留待学习者按需展开子章节深挖），宁缺毋滥、绝不凑数。",
          "2. 【严禁空洞模板水课】绝对禁止生成放到任何领域都能套用的万能水课标题，例如「发展简史/历史沿革」「行业概况/背景介绍」「主流工具与生态盘点」「未来趋势与前沿展望」「综合案例与总结反思」等；每一课的标题必须具体、有辨识度、一眼就能看出要学哪个硬核概念或机制。",
          "3. 【简介必须落到具体概念】每一节的 summary（45-90字）必须明确写出：本节具体讲哪几个核心概念/机制、它解决什么真实问题、学完能看懂或判断什么；不要写空泛口号，也不要在标题或简介里机械堆砌「框架」「模块」「全景」等元话术；如果摸底显示基础薄弱，用通俗直白的语言解释专业概念。",
          "4. 【清晰的认知递进】按照“核心基石概念 → 关键运作机制 → 典型冲突与权衡 → 真实场景迁移”的逻辑排序，并用 overviewLinks 准确标出前置依赖（PREREQUISITE）与横向关联（RELATED）。",
          "5. 明确整门课的 objective（用 1~2 句大白话讲清这个领域是干什么的、解决什么核心问题）与 targetLevel（学完能看懂或判断什么实际问题）。",
          '严格返回 JSON：{ "objective": "课程总目标", "targetLevel": "学完能达到的水平", "lessons": [{ "key": "l1", "title": "具体核心概念课时标题", "summary": "本节核心概念、解决的问题与收获（45-90字）", "difficulty": 1-5 }], "overviewLinks": [{ "from": "l1", "to": "l2", "type": "PREREQUISITE" | "RELATED", "label": "简短关系词" }] }',
        ].join("\n"),
        userPrompt: [
          `学习主题：${input.title}`,
          input.objective ? `学习者关注目标：${input.objective}` : "",
          input.targetLevel ? `期望达到水平：${input.targetLevel}` : "",
          input.diagnosticContext
            ? `【课前摸底结论（请据此调整切入视角与语言通俗度，但绝不要降低核心概念的含金量）】\n${input.diagnosticContext}`
            : "",
          input.learnerIdentity || input.learnerBackgroundBio
            ? `学习者身份背景：${input.learnerIdentity || "未指定"}${input.learnerBackgroundBio ? `（${input.learnerBackgroundBio}）` : ""}（课程简介中的场景举例可适当贴合该视角，但绝不强行硬凑，也不要改变学科核心脉络）`
            : "",
          input.priorMasteredTitles.length
            ? `学习者此前在其他主题已掌握的内容（可直接衔接、减少重复铺垫）：${input.priorMasteredTitles.join("、")}`
            : "",
          input.previousLessonTitles?.length
            ? `【重新生成说明】学习者对上一版大纲（${input.previousLessonTitles.join(" / ")}）不够满意，希望你彻底重新梳理，剔除空泛、边缘或不重要的章节，更精准地抓住「${input.title}」最硬核的关键概念与机制。`
            : "",
          input.regenerateFeedback
            ? `【学习者本次明确提出的调整要求（务必优先满足）】\n${input.regenerateFeedback}`
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
        review: {
          scene: "course_syllabus",
          contextSummary: `课程大纲设计主题：${input.title}${input.objective ? `；目标：${input.objective}` : ""}${input.regenerateFeedback ? `；用户重生成要求：${input.regenerateFeedback}` : ""}${input.diagnosticContext ? `；摸底背景：${input.diagnosticContext.slice(0, 120)}` : ""}`,
        },
      });

      if (Array.isArray(data.lessons) && data.lessons.length >= 3) {
        return {
          objective: data.objective,
          targetLevel: data.targetLevel,
          lessons: data.lessons.slice(0, 8),
          overviewLinks: Array.isArray(data.overviewLinks)
            ? data.overviewLinks
            : [],
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== "DEMO_MODE_NO_API_KEY") {
        this.logger.error(`Course syllabus LLM error for "${input.title}": ${msg}`);
        throw new BadRequestException(`AI 模型调用失败：${msg}`);
      }
      this.logger.warn(`Course syllabus demo fallback for "${input.title}"`);
    }

    return this.buildFallbackCourse(input.title);
  }

  private async generateSubNodes(input: {
    accountId: string;
    goalTitle: string;
    parentTitle: string;
    parentSummary: string;
  }): Promise<Array<{ title: string; summary: string }>> {
    try {
      const { data } = await this.ai.chatJson<{
        nodes: Array<{ title: string; summary: string }>;
      }>({
        accountId: input.accountId,
        tier: "fast",
        temperature: 0.4,
        fastInteractive: true,
        systemPrompt:
          '你是 StudyOS 章节细节深挖引擎。主干节点负责建立全局框架，现在学习者选择对指定框架模块进行细化深挖。请将其拆分为 3 个由浅入深、聚焦具体原理/关键机制/实战细节的子章节。返回 JSON：{ "nodes": [{ "title": "...", "summary": "..." }] }',
        userPrompt: `所属领域框架：${input.goalTitle}\n待细化的框架模块：${input.parentTitle}\n模块简介：${input.parentSummary}`,
        review: {
          scene: "node_expand",
          contextSummary: `所属课程：${input.goalTitle}；待细化章节：${input.parentTitle}（${input.parentSummary}）`,
          parentTitle: input.parentTitle,
        },
      });
      if (Array.isArray(data.nodes) && data.nodes.length > 0) {
        return data.nodes.slice(0, 4);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== "DEMO_MODE_NO_API_KEY") {
        this.logger.error(`Sub-node expand LLM error: ${msg}`);
        throw new BadRequestException(`AI 模型调用失败：${msg}`);
      }
    }

    return [
      {
        title: `${input.parentTitle} · 核心原理拆解`,
        summary: `深入拆解「${input.parentTitle}」背后的底层机制与关键要素。`,
      },
      {
        title: `${input.parentTitle} · 关键细节与权衡`,
        summary: `剖析「${input.parentTitle}」在实践中的核心参数、取舍与常见坑点。`,
      },
      {
        title: `${input.parentTitle} · 真实案例深挖`,
        summary: `结合具体行业案例，掌握「${input.parentTitle}」的落地应用与判断方法。`,
      },
    ];
  }

  private buildFallbackCourse(title: string): DesignedCoursePayload {
    return {
      objective: `通过 8 节核心课程快速掌握「${title}」的完整脉络与关键边界（细节可随时按章节展开深挖）`,
      targetLevel: "听懂核心概念与行话，看清整体逻辑并明确后续深挖方向",
      lessons: [
        { key: "l1", title: `${title}到底在解决什么问题`, summary: `本节内容：搞清「${title}」的诞生背景、核心矛盾以及它存在的真正价值。`, difficulty: 1 },
        { key: "l2", title: `必须先懂的核心概念与术语`, summary: `本节内容：梳理支撑「${title}」最底层的 3–5 个基础概念，扫清阅读和交流障碍。`, difficulty: 1 },
        { key: "l3", title: `核心组成与角色分工`, summary: `本节内容：看清「${title}」由哪几大关键部分构成，以及它们之间如何协同配合。`, difficulty: 2 },
        { key: "l4", title: `核心运行机制与关键链路`, summary: `本节内容：串起从输入到输出的主流程，理解「${title}」内部最关键的因果链条。`, difficulty: 2 },
        { key: "l5", title: `主流方法、路线与权衡`, summary: `本节内容：对比「${title}」领域常见的不同路线，明白各自的优缺点与适用条件。`, difficulty: 3 },
        { key: "l6", title: `典型应用场景与行业生态`, summary: `本节内容：看清「${title}」在真实世界的主要落地场景、上下游角色与价值闭环。`, difficulty: 3 },
        { key: "l7", title: `常见误区、瓶颈与失效边界`, summary: `本节内容：识别最容易混淆的概念与瓶颈，明确什么时候该用、什么时候不该用。`, difficulty: 4 },
        { key: "l8", title: `演进趋势与全局串联`, summary: `本节内容：梳理「${title}」的发展方向，把前面学过的内容串成一张完整地图。`, difficulty: 4 },
      ],
      overviewLinks: [
        { from: "l1", to: "l2", type: "PREREQUISITE", label: "基础" },
        { from: "l2", to: "l3", type: "PREREQUISITE", label: "结构" },
        { from: "l3", to: "l4", type: "PREREQUISITE", label: "流转" },
        { from: "l4", to: "l5", type: "PREREQUISITE", label: "权衡" },
        { from: "l3", to: "l6", type: "PREREQUISITE", label: "落地" },
        { from: "l5", to: "l7", type: "PREREQUISITE", label: "边界" },
        { from: "l6", to: "l8", type: "PREREQUISITE", label: "演进" },
        { from: "l7", to: "l8", type: "PREREQUISITE", label: "复盘" },
        { from: "l5", to: "l6", type: "RELATED", label: "选型映射" },
      ],
    };
  }

  private toGoalSummary(goal: {
    id: string;
    profileId: string;
    title: string;
    objective: string;
    targetLevel: string;
    status: "ACTIVE" | "COMPLETED" | "ARCHIVED";
    createdAt: Date;
    nodes: Array<{ status: string; lastStudiedAt: Date | null }>;
  }): LearningGoalSummaryDto {
    return {
      id: goal.id,
      profileId: goal.profileId,
      title: goal.title,
      objective: goal.objective,
      targetLevel: goal.targetLevel,
      status: goal.status,
      totalNodes: goal.nodes.length,
      masteredNodes: goal.nodes.filter(
        (n) => n.status === "MASTERED" || n.status === "SKIPPED"
      ).length,
      inProgressNodes: goal.nodes.filter((n) => n.status === "IN_PROGRESS")
        .length,
      needsReviewNodes: goal.nodes.filter((n) => n.status === "NEEDS_REVIEW")
        .length,
      createdAt: goal.createdAt.toISOString(),
      lastStudiedAt: goal.nodes.reduce<Date | null>(
        (latest, node) =>
          node.lastStudiedAt && (!latest || node.lastStudiedAt > latest)
            ? node.lastStudiedAt
            : latest,
        null
      )?.toISOString() ?? null,
    };
  }

  private toNodeDto(node: {
    id: string;
    goalId: string;
    parentNodeId: string | null;
    title: string;
    summary: string;
    difficulty: number;
    orderIndex: number;
    status: "NOT_STARTED" | "IN_PROGRESS" | "NEEDS_REVIEW" | "MASTERED" | "SKIPPED";
    masteryScore: number;
    confidence: number;
    reviewStage: number;
    nextReviewAt: Date | null;
    lastStudiedAt: Date | null;
    flashcardsJson?: unknown;
    mistakesJson?: unknown;
    feynmanExplanation?: string | null;
    sessions?: Array<{ id: string }>;
  }): KnowledgeNodeDto {
    const flashcards = Array.isArray(node.flashcardsJson)
      ? (node.flashcardsJson as KnowledgeNodeDto["flashcards"])
      : [];
    const mistakes = Array.isArray(node.mistakesJson)
      ? (node.mistakesJson as KnowledgeNodeDto["mistakes"])
      : [];
    return {
      id: node.id,
      goalId: node.goalId,
      parentNodeId: node.parentNodeId,
      title: node.title,
      summary: node.summary,
      difficulty: node.difficulty,
      orderIndex: node.orderIndex,
      status: node.status,
      masteryScore: node.masteryScore,
      confidence: node.confidence,
      reviewStage: node.reviewStage,
      nextReviewAt: node.nextReviewAt?.toISOString() ?? null,
      lastStudiedAt: node.lastStudiedAt?.toISOString() ?? null,
      flashcards,
      mistakes,
      feynmanExplanation: node.feynmanExplanation ?? null,
      latestCompletedSessionId: node.sessions?.[0]?.id ?? null,
    };
  }

  private toEdgeDto(edge: {
    id: string;
    goalId: string;
    sourceNodeId: string;
    targetNodeId: string;
    edgeType: EdgeType;
    label: string | null;
  }): KnowledgeEdgeDto {
    return {
      id: edge.id,
      goalId: edge.goalId,
      sourceNodeId: edge.sourceNodeId,
      targetNodeId: edge.targetNodeId,
      edgeType: edge.edgeType,
      label: edge.label,
    };
  }
}
