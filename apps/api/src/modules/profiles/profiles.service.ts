import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  CreateProfileRequest,
  LearnerProfileDto,
  UpdateProfileRequest,
} from "@studyos/protocol";
import type { AgeBand, UiTheme } from "@studyos/database";
import { PrismaService } from "../../prisma/prisma.service";

function defaultThemeForAgeBand(ageBand: AgeBand): UiTheme {
  return ageBand === "EARLY_CHILDHOOD" || ageBand === "CHILD"
    ? "CHILD"
    : "YOUTH";
}

@Injectable()
export class ProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(accountId: string): Promise<LearnerProfileDto[]> {
    const profiles = await this.prisma.learnerProfile.findMany({
      where: { accountId },
      orderBy: { createdAt: "asc" },
    });
    return profiles.map(this.toDto);
  }

  async create(
    accountId: string,
    input: CreateProfileRequest
  ): Promise<LearnerProfileDto> {
    const count = await this.prisma.learnerProfile.count({
      where: { accountId },
    });
    if (count >= 8) {
      throw new BadRequestException("单个账号最多创建 8 个学习者档案");
    }

    const ageBand = input.ageBand as AgeBand;
    const uiTheme =
      (input.uiTheme as UiTheme | undefined) ?? defaultThemeForAgeBand(ageBand);

    const created = await this.prisma.$transaction(async (tx) => {
      const profile = await tx.learnerProfile.create({
        data: {
          accountId,
          name: input.name.trim(),
          avatar: input.avatar,
          ageBand,
          uiTheme,
          isDefault: count === 0,
        },
      });
      await tx.learnerHabitProfile.create({
        data: { profileId: profile.id },
      });
      return profile;
    });

    return this.toDto(created);
  }

  async update(
    accountId: string,
    profileId: string,
    input: UpdateProfileRequest
  ): Promise<LearnerProfileDto> {
    const existing = await this.prisma.learnerProfile.findFirst({
      where: { id: profileId, accountId },
    });
    if (!existing) {
      throw new NotFoundException("学习者档案不存在");
    }

    const nextAgeBand = (input.ageBand as AgeBand | undefined) ?? existing.ageBand;
    const nextTheme =
      (input.uiTheme as UiTheme | undefined) ??
      (input.ageBand ? defaultThemeForAgeBand(nextAgeBand) : existing.uiTheme);

    const updated = await this.prisma.learnerProfile.update({
      where: { id: profileId },
      data: {
        name: input.name?.trim() ?? existing.name,
        avatar: input.avatar ?? existing.avatar,
        ageBand: nextAgeBand,
        uiTheme: nextTheme,
      },
    });

    return this.toDto(updated);
  }

  async remove(accountId: string, profileId: string): Promise<{ deleted: true }> {
    const existing = await this.prisma.learnerProfile.findFirst({
      where: { id: profileId, accountId },
    });
    if (!existing) {
      throw new NotFoundException("学习者档案不存在");
    }
    if (existing.isDefault) {
      throw new BadRequestException("不能删除默认学习者档案");
    }

    await this.prisma.learnerProfile.delete({ where: { id: profileId } });
    return { deleted: true };
  }

  async getReport(accountId: string, profileId: string) {
    const profile = await this.prisma.learnerProfile.findFirst({
      where: { id: profileId, accountId },
      include: {
        habitProfile: true,
        goals: {
          include: {
            nodes: {
              select: {
                id: true,
                title: true,
                status: true,
                masteryScore: true,
                nextReviewAt: true,
              },
            },
          },
        },
        sessions: {
          orderBy: { startedAt: "desc" },
          take: 10,
          include: {
            node: { select: { title: true } },
            goal: { select: { title: true } },
          },
        },
      },
    });

    if (!profile) {
      throw new NotFoundException("学习者档案不存在");
    }

    return {
      profile: this.toDto(profile),
      habitProfile: profile.habitProfile,
      goals: profile.goals.map((g) => ({
        id: g.id,
        title: g.title,
        status: g.status,
        totalNodes: g.nodes.length,
        masteredNodes: g.nodes.filter((n) => n.status === "MASTERED").length,
        weakNodes: g.nodes.filter((n) => n.status === "NEEDS_REVIEW"),
      })),
      recentSessions: profile.sessions.map((s) => ({
        id: s.id,
        goalTitle: s.goal.title,
        nodeTitle: s.node.title,
        status: s.status,
        dampStage: s.dampStage,
        summaryMarkdown: s.summaryMarkdown,
        startedAt: s.startedAt.toISOString(),
        completedAt: s.completedAt?.toISOString() ?? null,
      })),
    };
  }

  private toDto(profile: {
    id: string;
    accountId: string;
    name: string;
    avatar: string;
    ageBand: AgeBand;
    uiTheme: UiTheme;
    isDefault: boolean;
    createdAt: Date;
  }): LearnerProfileDto {
    return {
      id: profile.id,
      accountId: profile.accountId,
      name: profile.name,
      avatar: profile.avatar,
      ageBand: profile.ageBand,
      uiTheme: profile.uiTheme,
      isDefault: profile.isDefault,
      createdAt: profile.createdAt.toISOString(),
    };
  }
}
