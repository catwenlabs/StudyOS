import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";
import type { AuthenticatedAccount } from "./auth.types";

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedAccount;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      throw new UnauthorizedException("未提供登录凭证");
    }

    const token = authHeader.slice(7).trim();
    try {
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        email: string;
        role: "USER" | "ADMIN";
        type: string;
      }>(token, {
        secret: this.config.get<string>(
          "JWT_ACCESS_SECRET",
          "dev-access-secret-studyos-change-me"
        ),
      });

      if (payload.type !== "access") {
        throw new UnauthorizedException("无效的访问令牌类型");
      }

      request.user = {
        accountId: payload.sub,
        email: payload.email,
        role: payload.role,
      };
      return true;
    } catch {
      throw new UnauthorizedException("登录凭证已过期或无效");
    }
  }
}
