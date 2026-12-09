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
} from "@studyos/protocol";
import type { AgeBand, EdgeType } from "@studyos/database";
import { PrismaService } from "../../prisma/prisma.service";
import { AiGatewayService } from "../ai/ai-gateway.service";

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

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiGatewayService
  ) {}

  async listGoals(profileId: string): Promise<LearningGoalSummaryDto[]> {
    const goals = await this.prisma.learningGoal.findMany({
      where: { profileId },
      include: { nodes: { select: { status: true } } },
      orderBy: { createdAt: "desc" },
    });

    return goals.map((g) => this.toGoalSummary(g));
  }

  async diagnoseCourse(
    accountId: string,
    profileId: string,
    input: DiagnoseCourseRequest
  ): Promise<DiagnoseCourseResponse> {
    const profile = await this.prisma.learnerProfile.findUniqueOrThrow({
      where: { id: profileId },
    });
    const isChild =
      profile.ageBand === "CHILD" || profile.ageBand === "EARLY_CHILDHOOD";
    const learnerTurns = input.history.filter((h) => h.role === "learner").length;
    const mustFinishNow = learnerTurns >= 2;

    try {
      const { data } = await this.ai.chatJson<{
        readyToDesign?: boolean;
        tutorMessage?: string;
        quickChoices?: string[];
        foundationSummary?: string | null;
        isWeakFoundation?: boolean;
        teachingStyleDirective?: string | null;
      }>({
        accountId,
        tier: "fast",
        temperature: 0.4,
        fastInteractive: true,
        systemPrompt: [
          "你是 StudyOS 的课前摸底导师。目标是在 1~2 轮轻松对话内摸清学习者的真实基础、前置缺口和学习目的，以便为他量身定制课程路径。",
          "不要让用户选「初级/中级/高级」这种冷冰冰的档位，而是用温暖自然、贴合该学科的问题来聊。",
          isChild
            ? "当前学习者是小学儿童，语气亲切活泼，问题极简，给 3 个可爱短选项。"
            : "当前学习者是青年，问题直击要害且轻松无压力，给 3~4 个快捷回复选项（用户也可以自己打字）。",
          "【核心原则】如果从对话中判断用户基础比较薄弱（如忘光前置知识、零基础、怕公式），必须在 teachingStyleDirective 中明确要求：全程尽量使用口语化、生活化、接地气的表达和日常例子，严禁一上来甩晦涩公式和术语，先建直觉再逐步拆解符号。",
          mustFinishNow
            ? "当前已经聊完 2 轮，你【必须】把 readyToDesign 设为 true，并给出 foundationSummary 和 teachingStyleDirective。"
            : "如果第 1 轮回答已经非常明确（例如明确说明完全零基础或已有扎实背景），也可以直接把 readyToDesign 设为 true；否则最多再追问 1 个具体的小直觉问题。",
          '严格返回 JSON：{ "readyToDesign": true/false, "tutorMessage": "发给用户的简短自然回复（50-100字）", "quickChoices": ["快捷选项1", "快捷选项2", "快捷选项3"], "foundationSummary": "readyToDesign为true时总结学习者基础，否则null", "isWeakFoundation": true/false, "teachingStyleDirective": "readyToDesign为true时写给课程设计和课堂老师的教学风格指令，否则null" }',
        ].join("\n"),
        userPrompt: [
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
      });

      const ready = mustFinishNow ? true : Boolean(data.readyToDesign);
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
        };
      }
      const lastMsg = input.history[input.history.length - 1]?.text ?? "";
      const weak = /零基础|忘光|没接触|薄弱|不太懂/.test(lastMsg);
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
      ageBand: profile.ageBand,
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
            `从零系统掌握「${input.title.trim()}」核心知识并能独立应用`,
          targetLevel:
            input.targetLevel?.trim() ||
            generated.targetLevel ||
            (profile.ageBand === "CHILD" ? "能用自己的话讲清楚并完成闯关" : "能够独立分析真实案例"),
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
      },
      nodes: createdGoal.nodes,
      edges: createdGoal.edges,
      priorMasteredHints: priorMasteredTitles.slice(0, 6),
    };
  }

  async getGraph(profileId: string, goalId: string): Promise<LearningGraphDto> {
    const goal = await this.prisma.learningGoal.findFirst({
      where: { id: goalId, profileId },
      include: {
        nodes: { orderBy: { orderIndex: "asc" } },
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

    // Guardrail 3: max 30 nodes per learning graph
    if (goal.nodes.length >= 30) {
      throw new BadRequestException(
        "当前学习图谱节点已达上限（30 个），建议先专注学习或新建专项主题"
      );
    }

    const subNodes = await this.generateSubNodes({
      accountId,
      goalTitle: goal.title,
      parentTitle: parent.title,
      parentSummary: parent.summary,
      ageBand: goal.profile.ageBand,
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
    ageBand: AgeBand;
    priorMasteredTitles: string[];
  }): Promise<DesignedCoursePayload> {
    const isChild =
      input.ageBand === "CHILD" || input.ageBand === "EARLY_CHILDHOOD";
    try {
      const { data } = await this.ai.chatJson<DesignedCoursePayload>({
        accountId: input.accountId,
        tier: "fast",
        temperature: 0.4,
        fastInteractive: true,
        systemPrompt: [
          "你是 StudyOS 的私人课程设计师。你的核心职责是先为学习者设计一门循序渐进的完整课程：",
          "1. 明确整门课的课程总目标（objective）和学完后能达到的实际能力（targetLevel）；",
          "2. 规划 8 到 10 节由浅入深的课时（lessons），每一节必须写清楚：这节课具体学什么、学完能理解或解决什么问题；",
          "3. 如果课前摸底显示学习者基础较薄弱，前 2~3 课必须安排生活化直觉入门和必备前置概念铺垫，课时标题和简介必须口语化、接地气，避免一上来就抛出抽象公式和吓人的学术术语；",
          "4. 最后顺带标出课时之间的前后衔接与关联关系（overviewLinks），仅供学习者在总览图谱中检视全貌。",
          isChild
            ? "当前学习者是小学儿童（7–12 岁），课时标题要生动有趣、每节只聚焦一个生活化小主题。"
            : "当前学习者是青年，根据其摸底基础动态决定起步深浅，从直觉理解逐步过渡到实战应用。",
          '严格返回 JSON：{ "objective": "课程总目标", "targetLevel": "学完能达到的能力", "lessons": [{ "key": "l1", "title": "课时标题", "summary": "本节学习内容与验收目标（40-80字）", "difficulty": 1-5 }], "overviewLinks": [{ "from": "l1", "to": "l2", "type": "PREREQUISITE" | "RELATED", "label": "简短关系词" }] }',
        ].join("\n"),
        userPrompt: [
          `想学的主题：${input.title}`,
          input.objective ? `学习者期望目标：${input.objective}` : "",
          input.targetLevel ? `期望达到水平：${input.targetLevel}` : "",
          input.diagnosticContext
            ? `【课前摸底结论（请严格据此定制路径与深浅）】\n${input.diagnosticContext}`
            : "",
          input.priorMasteredTitles.length
            ? `学习者此前在其他课程已掌握的内容（可跳过重复入门、直接衔接）：${input.priorMasteredTitles.join("、")}`
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
      });

      if (Array.isArray(data.lessons) && data.lessons.length >= 4) {
        return {
          objective: data.objective,
          targetLevel: data.targetLevel,
          lessons: data.lessons.slice(0, 12),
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

    return this.buildFallbackCourse(input.title, isChild);
  }

  private async generateSubNodes(input: {
    accountId: string;
    goalTitle: string;
    parentTitle: string;
    parentSummary: string;
    ageBand: AgeBand;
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
          '你是 StudyOS 知识图谱细分引擎。请将指定知识节点拆分为 3 个更细颗粒度的循序渐进子节点。返回 JSON：{ "nodes": [{ "title": "...", "summary": "..." }] }',
        userPrompt: `所属主题：${input.goalTitle}\n待细分节点：${input.parentTitle}\n简介：${input.parentSummary}\n年龄段：${input.ageBand}`,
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
        title: `${input.parentTitle} · 核心直觉`,
        summary: `用生活案例建立对「${input.parentTitle}」的第一直觉。`,
      },
      {
        title: `${input.parentTitle} · 关键机制`,
        summary: `拆解「${input.parentTitle}」背后的核心因果与边界条件。`,
      },
      {
        title: `${input.parentTitle} · 实战应用`,
        summary: `在真实场景中独立运用「${input.parentTitle}」解决问题。`,
      },
    ];
  }

  private buildFallbackCourse(
    title: string,
    isChild: boolean
  ): DesignedCoursePayload {
    if (isChild) {
      return {
        objective: `通过 8 节趣味互动课，让孩子从生活现象轻松搞懂「${title}」`,
        targetLevel: "能用自己的话讲给家人听，并独立完成生活中的小应用",
        lessons: [
          { key: "l1", title: `初识${title}`, summary: `本节学习：从身边的有趣现象认识「${title}」是什么、有什么用。`, difficulty: 1 },
          { key: "l2", title: `发现${title}的小规律`, summary: `本节学习：通过小故事总结「${title}」最核心的一两条规律。`, difficulty: 1 },
          { key: "l3", title: `动手玩转${title}`, summary: `本节学习：在生活小场景里亲手选一选、试一试怎么用。`, difficulty: 2 },
          { key: "l4", title: `避开最容易踩的小坑`, summary: `本节学习：辨别关于「${title}」最容易搞混的两个想法。`, difficulty: 2 },
          { key: "l5", title: `把知识串成故事`, summary: `本节学习：把前面学到的小规律连起来，看懂完整过程。`, difficulty: 3 },
          { key: "l6", title: `生活中的大用处`, summary: `本节学习：看看科学家和大人是怎么用「${title}」解决实际问题的。`, difficulty: 3 },
          { key: "l7", title: `轮到你当小老师`, summary: `本节学习：用自己的话把「${title}」讲给 AI 小助手听，检验真懂。`, difficulty: 4 },
          { key: "l8", title: `毕业综合小挑战`, summary: `本节学习：综合运用全部所学，完成一次趣味闯关验收！`, difficulty: 4 },
        ],
        overviewLinks: [
          { from: "l1", to: "l2", type: "PREREQUISITE", label: "先修" },
          { from: "l2", to: "l3", type: "PREREQUISITE", label: "练习" },
          { from: "l2", to: "l4", type: "PREREQUISITE", label: "辨析" },
          { from: "l3", to: "l5", type: "PREREQUISITE", label: "串联" },
          { from: "l4", to: "l5", type: "PREREQUISITE", label: "串联" },
          { from: "l5", to: "l6", type: "PREREQUISITE", label: "应用" },
          { from: "l6", to: "l7", type: "PREREQUISITE", label: "复述" },
          { from: "l7", to: "l8", type: "PREREQUISITE", label: "通关" },
          { from: "l3", to: "l6", type: "RELATED", label: "生活呼应" },
        ],
      };
    }

    return {
      objective: `通过 8 节循序渐进的互动课，从零建立「${title}」的完整认知并能独立分析真实问题`,
      targetLevel: "能脱稿讲清核心原理，并对陌生案例做出合理判断",
      lessons: [
        { key: "l1", title: `${title}到底在解决什么问题`, summary: `本节学习：建立对「${title}」的整体直觉，明确它要解决的核心矛盾与适用范围。`, difficulty: 1 },
        { key: "l2", title: `必须先懂的核心基础概念`, summary: `本节学习：用通俗类比掌握「${title}」最底层的 3 个基础概念，扫清术语障碍。`, difficulty: 1 },
        { key: "l3", title: `核心运行机制与因果链`, summary: `本节学习：推导「${title}」内部的运作逻辑，搞清楚“为什么会这样”。`, difficulty: 2 },
        { key: "l4", title: `决定结果的关键变量`, summary: `本节学习：拆解影响结果变化的核心因素，学会判断变量变动带来的连锁反应。`, difficulty: 2 },
        { key: "l5", title: `最容易混淆的概念边界`, summary: `本节学习：对比相似概念与常见误区，建立清晰的判断边界。`, difficulty: 3 },
        { key: "l6", title: `经典分析方法与实战框架`, summary: `本节学习：掌握分析「${title}」问题的标准思考步骤与常用模型。`, difficulty: 3 },
        { key: "l7", title: `反例、例外与失效条件`, summary: `本节学习：通过反直觉案例理解理论何时失效，避免生搬硬套。`, difficulty: 4 },
        { key: "l8", title: `真实案例综合分析验收`, summary: `本节学习：独立剖析一个真实复杂案例，完成从“听懂”到“会用”的闭环验收。`, difficulty: 4 },
      ],
      overviewLinks: [
        { from: "l1", to: "l2", type: "PREREQUISITE", label: "入门" },
        { from: "l2", to: "l3", type: "PREREQUISITE", label: "原理" },
        { from: "l2", to: "l5", type: "PREREQUISITE", label: "辨析" },
        { from: "l3", to: "l4", type: "PREREQUISITE", label: "深化" },
        { from: "l4", to: "l6", type: "PREREQUISITE", label: "方法" },
        { from: "l5", to: "l7", type: "PREREQUISITE", label: "边界" },
        { from: "l6", to: "l8", type: "PREREQUISITE", label: "实战" },
        { from: "l7", to: "l8", type: "PREREQUISITE", label: "纠偏" },
        { from: "l4", to: "l7", type: "RELATED", label: "条件反转" },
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
    nodes: Array<{ status: string }>;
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
  }): KnowledgeNodeDto {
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
