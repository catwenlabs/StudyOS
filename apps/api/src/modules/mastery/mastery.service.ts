import { Injectable } from "@nestjs/common";
import type { TodayReviewNodeDto } from "@studyos/protocol";
import { PrismaService } from "../../prisma/prisma.service";
import {
  computeNextReviewSchedule,
  computeNodeMastery,
} from "./mastery-calculator";

@Injectable()
export class MasteryService {
  constructor(private readonly prisma: PrismaService) {}

  async recalculateNode(profileId: string, nodeId: string) {
    const node = await this.prisma.knowledgeNode.findUnique({
      where: { id: nodeId },
    });
    if (!node) return null;

    const evidences = await this.prisma.learningEvidence.findMany({
      where: { profileId, nodeId },
      orderBy: { createdAt: "asc" },
    });

    const computed = computeNodeMastery(
      evidences.map((e) => ({
        dimension: e.dimension,
        score: e.score,
        confidence: e.confidence,
      })),
      node.status
    );

    let reviewStage = node.reviewStage;
    let nextReviewAt = node.nextReviewAt;
    if (computed.status === "MASTERED" && !node.nextReviewAt) {
      const schedule = computeNextReviewSchedule({
        currentStage: node.reviewStage,
        passed: true,
      });
      reviewStage = schedule.reviewStage;
      nextReviewAt = schedule.nextReviewAt;
    }

    return this.prisma.knowledgeNode.update({
      where: { id: nodeId },
      data: {
        masteryScore: computed.masteryScore,
        confidence: computed.confidence,
        status: computed.status,
        reviewStage,
        nextReviewAt,
        lastStudiedAt: new Date(),
      },
    });
  }

  async recordQuickReviewOutcome(nodeId: string, passed: boolean) {
    const node = await this.prisma.knowledgeNode.findUnique({
      where: { id: nodeId },
    });
    if (!node) return null;

    const schedule = computeNextReviewSchedule({
      currentStage: node.reviewStage,
      passed,
    });

    return this.prisma.knowledgeNode.update({
      where: { id: nodeId },
      data: {
        reviewStage: schedule.reviewStage,
        nextReviewAt: schedule.nextReviewAt,
        status: schedule.status,
        masteryScore: passed
          ? Math.min(100, Math.max(82, node.masteryScore + 5))
          : Math.max(40, node.masteryScore - 15),
        lastStudiedAt: new Date(),
      },
    });
  }

  async getTodayReviews(profileId: string): Promise<TodayReviewNodeDto[]> {
    const now = new Date();
    const nodes = await this.prisma.knowledgeNode.findMany({
      where: {
        goal: { profileId, status: "ACTIVE" },
        OR: [
          { nextReviewAt: { lte: now } },
          { status: "NEEDS_REVIEW" },
        ],
      },
      include: {
        goal: { select: { id: true, title: true } },
      },
      orderBy: [{ status: "asc" }, { nextReviewAt: "asc" }],
      take: 12,
    });

    return nodes.map((n) => ({
      nodeId: n.id,
      goalId: n.goal.id,
      goalTitle: n.goal.title,
      nodeTitle: n.title,
      masteryScore: n.masteryScore,
      status: n.status,
      reviewStage: n.reviewStage,
      nextReviewAt: n.nextReviewAt?.toISOString() ?? null,
    }));
  }
}
