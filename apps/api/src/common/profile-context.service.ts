import { Injectable, NotFoundException } from "@nestjs/common";
import type { LearnerProfile } from "@studyos/database";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class ProfileContextService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveProfile(
    accountId: string,
    requestedProfileId?: string
  ): Promise<LearnerProfile> {
    if (requestedProfileId) {
      const profile = await this.prisma.learnerProfile.findFirst({
        where: { id: requestedProfileId, accountId },
      });
      if (!profile) {
        throw new NotFoundException("指定的学习者档案不存在或无权访问");
      }
      return profile;
    }

    const fallback = await this.prisma.learnerProfile.findFirst({
      where: { accountId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
    if (!fallback) {
      throw new NotFoundException("当前账号下尚未创建学习者档案");
    }
    return fallback;
  }
}
