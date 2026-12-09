import { Body, Controller, Get, Patch, Post, UseGuards } from "@nestjs/common";
import {
  UpdateLlmSettingsRequestSchema,
  type UpdateLlmSettingsRequest,
} from "@studyos/protocol";
import { ZodValidationPipe } from "../../common/zod-validation.pipe";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentAccount } from "../auth/current-account.decorator";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { AiGatewayService } from "./ai-gateway.service";

@UseGuards(JwtAuthGuard)
@Controller("settings/llm")
export class SettingsController {
  constructor(private readonly aiGateway: AiGatewayService) {}

  @Get()
  get(@CurrentAccount() account: AuthenticatedAccount) {
    return this.aiGateway.getAccountSettings(account.accountId);
  }

  @Patch()
  update(
    @CurrentAccount() account: AuthenticatedAccount,
    @Body(new ZodValidationPipe(UpdateLlmSettingsRequestSchema))
    body: UpdateLlmSettingsRequest
  ) {
    return this.aiGateway.updateAccountSettings(account.accountId, body);
  }

  @Post("test")
  test(
    @CurrentAccount() account: AuthenticatedAccount,
    @Body()
    body?: {
      llmBaseUrl?: string;
      llmApiKey?: string;
      fastModel?: string;
    }
  ) {
    return this.aiGateway.testConnection(account.accountId, body);
  }
}
