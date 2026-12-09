import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import {
  LoginRequestSchema,
  RefreshRequestSchema,
  RegisterRequestSchema,
  type LoginRequest,
  type RefreshRequest,
  type RegisterRequest,
} from "@studyos/protocol";
import { ZodValidationPipe } from "../../common/zod-validation.pipe";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { CurrentAccount } from "./current-account.decorator";
import type { AuthenticatedAccount } from "./auth.types";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("register")
  register(
    @Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest
  ) {
    return this.authService.register(body);
  }

  @Post("login")
  login(@Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest) {
    return this.authService.login(body);
  }

  @Post("refresh")
  refresh(
    @Body(new ZodValidationPipe(RefreshRequestSchema)) body: RefreshRequest
  ) {
    return this.authService.refresh(body.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  me(@CurrentAccount() account: AuthenticatedAccount) {
    return this.authService.getMe(account.accountId);
  }
}
