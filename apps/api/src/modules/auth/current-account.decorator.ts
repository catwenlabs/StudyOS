import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { AuthenticatedAccount } from "./auth.types";
import type { AuthenticatedRequest } from "./jwt-auth.guard";

export const CurrentAccount = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedAccount => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) {
      throw new Error("CurrentAccount decorator used without JwtAuthGuard");
    }
    return req.user;
  }
);
