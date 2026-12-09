import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  CreateProfileRequestSchema,
  UpdateProfileRequestSchema,
  type CreateProfileRequest,
  type UpdateProfileRequest,
} from "@studyos/protocol";
import { ZodValidationPipe } from "../../common/zod-validation.pipe";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentAccount } from "../auth/current-account.decorator";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { ProfilesService } from "./profiles.service";

@UseGuards(JwtAuthGuard)
@Controller("profiles")
export class ProfilesController {
  constructor(private readonly profilesService: ProfilesService) {}

  @Get()
  list(@CurrentAccount() account: AuthenticatedAccount) {
    return this.profilesService.list(account.accountId);
  }

  @Post()
  create(
    @CurrentAccount() account: AuthenticatedAccount,
    @Body(new ZodValidationPipe(CreateProfileRequestSchema))
    body: CreateProfileRequest
  ) {
    return this.profilesService.create(account.accountId, body);
  }

  @Patch(":profileId")
  update(
    @CurrentAccount() account: AuthenticatedAccount,
    @Param("profileId") profileId: string,
    @Body(new ZodValidationPipe(UpdateProfileRequestSchema))
    body: UpdateProfileRequest
  ) {
    return this.profilesService.update(account.accountId, profileId, body);
  }

  @Delete(":profileId")
  remove(
    @CurrentAccount() account: AuthenticatedAccount,
    @Param("profileId") profileId: string
  ) {
    return this.profilesService.remove(account.accountId, profileId);
  }

  @Get(":profileId/report")
  report(
    @CurrentAccount() account: AuthenticatedAccount,
    @Param("profileId") profileId: string
  ) {
    return this.profilesService.getReport(account.accountId, profileId);
  }
}
