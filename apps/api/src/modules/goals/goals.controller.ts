import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  CreateGoalRequestSchema,
  DiagnoseCourseRequestSchema,
  RegenerateGoalRequestSchema,
  type CreateGoalRequest,
  type DiagnoseCourseRequest,
  type RegenerateGoalRequest,
} from "@studyos/protocol";
import { ZodValidationPipe } from "../../common/zod-validation.pipe";
import { ProfileContextService } from "../../common/profile-context.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentAccount } from "../auth/current-account.decorator";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { GoalsService } from "./goals.service";

@UseGuards(JwtAuthGuard)
@Controller("goals")
export class GoalsController {
  constructor(
    private readonly profileContext: ProfileContextService,
    private readonly goalsService: GoalsService
  ) {}

  @Get()
  async list(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId?: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.goalsService.listGoals(profile.id);
  }

  @Get("recommendations")
  async recommendations(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId?: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.goalsService.getTopicRecommendations(
      account.accountId,
      profile.id
    );
  }

  @Post("diagnose")
  async diagnose(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Body(new ZodValidationPipe(DiagnoseCourseRequestSchema))
    body: DiagnoseCourseRequest
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.goalsService.diagnoseCourse(account.accountId, profile.id, body);
  }

  @Post()
  async create(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Body(new ZodValidationPipe(CreateGoalRequestSchema)) body: CreateGoalRequest
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.goalsService.createGoal(account.accountId, profile.id, body);
  }

  @Get(":goalId/graph")
  async graph(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Param("goalId") goalId: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.goalsService.getGraph(profile.id, goalId);
  }

  @Post(":goalId/regenerate")
  async regenerateGoal(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Param("goalId") goalId: string,
    @Body(new ZodValidationPipe(RegenerateGoalRequestSchema))
    body: RegenerateGoalRequest
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.goalsService.regenerateGoal(
      account.accountId,
      profile.id,
      goalId,
      body
    );
  }

  @Delete(":goalId")
  async deleteGoal(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Param("goalId") goalId: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.goalsService.deleteGoal(profile.id, goalId);
  }

  @Post(":goalId/nodes/:nodeId/skip")
  async skipNode(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Param("goalId") goalId: string,
    @Param("nodeId") nodeId: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.goalsService.skipNode(profile.id, goalId, nodeId);
  }

  @Post(":goalId/nodes/:nodeId/expand")
  async expandNode(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Param("goalId") goalId: string,
    @Param("nodeId") nodeId: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.goalsService.expandNode(
      account.accountId,
      profile.id,
      goalId,
      nodeId
    );
  }

  @Delete(":goalId/nodes/:nodeId")
  async deleteNode(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Param("goalId") goalId: string,
    @Param("nodeId") nodeId: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.goalsService.deleteNode(profile.id, goalId, nodeId);
  }
}
