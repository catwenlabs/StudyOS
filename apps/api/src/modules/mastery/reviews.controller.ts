import { Controller, Get, Headers, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentAccount } from "../auth/current-account.decorator";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { ProfileContextService } from "../../common/profile-context.service";
import { MasteryService } from "./mastery.service";

@UseGuards(JwtAuthGuard)
@Controller("reviews")
export class ReviewsController {
  constructor(
    private readonly profileContext: ProfileContextService,
    private readonly masteryService: MasteryService
  ) {}

  @Get("today")
  async today(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId?: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.masteryService.getTodayReviews(profile.id);
  }
}
