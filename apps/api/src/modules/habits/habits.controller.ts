import { Body, Controller, Get, Headers, Patch, UseGuards } from "@nestjs/common";
import {
  UpdateHabitProfileRequestSchema,
  type UpdateHabitProfileRequest,
} from "@studyos/protocol";
import { ZodValidationPipe } from "../../common/zod-validation.pipe";
import { ProfileContextService } from "../../common/profile-context.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentAccount } from "../auth/current-account.decorator";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { HabitsService } from "./habits.service";

@UseGuards(JwtAuthGuard)
@Controller("habits")
export class HabitsController {
  constructor(
    private readonly profileContext: ProfileContextService,
    private readonly habitsService: HabitsService
  ) {}

  @Get()
  async get(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId?: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.habitsService.getOrCreate(profile.id);
  }

  @Patch()
  async update(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Body(new ZodValidationPipe(UpdateHabitProfileRequestSchema))
    body: UpdateHabitProfileRequest
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.habitsService.updateOverrides(profile.id, body);
  }
}
