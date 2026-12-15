import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService, type JwtSignOptions } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import type {
  AuthAccountDto,
  AuthResponse,
  LearnerProfileDto,
  LoginRequest,
  RegisterRequest,
} from "@studyos/protocol";
import type { AgeBand, UiTheme } from "@studyos/database";
import { PrismaService } from "../../prisma/prisma.service";

function normalizeAdultAgeBand(ageBand: AgeBand): AgeBand {
  return ageBand === "EARLY_CHILDHOOD" || ageBand === "CHILD"
    ? "YOUNG_ADULT"
    : ageBand;
}

function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService
  ) {}

  async register(input: RegisterRequest): Promise<AuthResponse> {
    const requiredInvite = this.config.get<string>("INVITE_CODE", "").trim();
    if (requiredInvite && input.inviteCode?.trim() !== requiredInvite) {
      throw new ForbiddenException("内测邀请码无效或未填写");
    }

    const email = input.email.toLowerCase().trim();
    const existing = await this.prisma.account.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException("该邮箱已被注册");
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const defaultQuota = Number(
      this.config.get<string>("DEFAULT_DAILY_LLM_QUOTA", "200")
    );
    const uiTheme: UiTheme = "YOUTH";
    const ageBand = normalizeAdultAgeBand(input.defaultAgeBand as AgeBand);

    const created = await this.prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          email,
          passwordHash,
          dailyLlmQuota: Number.isFinite(defaultQuota) ? defaultQuota : 200,
        },
      });

      const profile = await tx.learnerProfile.create({
        data: {
          accountId: account.id,
          name: input.defaultProfileName,
          avatar: "🎓",
          ageBand,
          uiTheme,
          isDefault: true,
        },
      });

      await tx.learnerHabitProfile.create({
        data: {
          profileId: profile.id,
        },
      });

      return { account, profiles: [profile] };
    });

    const tokens = await this.issueTokens(
      created.account.id,
      created.account.email,
      created.account.role
    );

    return {
      ...tokens,
      account: {
        id: created.account.id,
        email: created.account.email,
        role: created.account.role,
        dailyLlmQuota: created.account.dailyLlmQuota,
        todayLlmCalls: 0,
      },
      profiles: created.profiles.map(this.toProfileDto),
    };
  }

  async login(input: LoginRequest): Promise<AuthResponse> {
    const email = input.email.toLowerCase().trim();
    const account = await this.prisma.account.findUnique({
      where: { email },
      include: {
        profiles: { orderBy: { createdAt: "asc" } },
      },
    });

    if (!account) {
      throw new UnauthorizedException("邮箱或密码错误");
    }

    const valid = await bcrypt.compare(input.password, account.passwordHash);
    if (!valid) {
      throw new UnauthorizedException("邮箱或密码错误");
    }

    const todayUsage = await this.prisma.dailyUsage.findUnique({
      where: {
        accountId_date: {
          accountId: account.id,
          date: getTodayDateKey(),
        },
      },
    });

    const tokens = await this.issueTokens(
      account.id,
      account.email,
      account.role
    );

    return {
      ...tokens,
      account: {
        id: account.id,
        email: account.email,
        role: account.role,
        dailyLlmQuota: account.dailyLlmQuota,
        todayLlmCalls: todayUsage?.llmCalls ?? 0,
      },
      profiles: account.profiles.map(this.toProfileDto),
    };
  }

  async refresh(refreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    try {
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        email: string;
        role: "USER" | "ADMIN";
        type: string;
      }>(refreshToken, {
        secret: this.config.get<string>(
          "JWT_REFRESH_SECRET",
          "dev-refresh-secret-studyos-change-me"
        ),
      });

      if (payload.type !== "refresh") {
        throw new UnauthorizedException("无效的刷新令牌");
      }

      const account = await this.prisma.account.findUnique({
        where: { id: payload.sub },
      });
      if (!account) {
        throw new UnauthorizedException("账号不存在");
      }

      return this.issueTokens(account.id, account.email, account.role);
    } catch {
      throw new UnauthorizedException("刷新令牌已过期或无效");
    }
  }

  async getMe(accountId: string): Promise<{
    account: AuthAccountDto;
    profiles: LearnerProfileDto[];
  }> {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
      include: {
        profiles: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!account) {
      throw new UnauthorizedException("账号不存在");
    }

    const todayUsage = await this.prisma.dailyUsage.findUnique({
      where: {
        accountId_date: {
          accountId: account.id,
          date: getTodayDateKey(),
        },
      },
    });

    return {
      account: {
        id: account.id,
        email: account.email,
        role: account.role,
        dailyLlmQuota: account.dailyLlmQuota,
        todayLlmCalls: todayUsage?.llmCalls ?? 0,
      },
      profiles: account.profiles.map(this.toProfileDto),
    };
  }

  private async issueTokens(
    accountId: string,
    email: string,
    role: "USER" | "ADMIN"
  ) {
    const accessSecret = this.config.get<string>(
      "JWT_ACCESS_SECRET",
      "dev-access-secret-studyos-change-me"
    );
    const refreshSecret = this.config.get<string>(
      "JWT_REFRESH_SECRET",
      "dev-refresh-secret-studyos-change-me"
    );
    const accessExpiresIn = this.config.get<string>(
      "JWT_ACCESS_EXPIRES_IN",
      "15m"
    ) as JwtSignOptions["expiresIn"];
    const refreshExpiresIn = this.config.get<string>(
      "JWT_REFRESH_EXPIRES_IN",
      "7d"
    ) as JwtSignOptions["expiresIn"];

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        { sub: accountId, email, role, type: "access" },
        { secret: accessSecret, expiresIn: accessExpiresIn }
      ),
      this.jwtService.signAsync(
        { sub: accountId, email, role, type: "refresh" },
        { secret: refreshSecret, expiresIn: refreshExpiresIn }
      ),
    ]);

    return { accessToken, refreshToken };
  }

  private toProfileDto(profile: {
    id: string;
    accountId: string;
    name: string;
    avatar: string;
    ageBand: AgeBand;
    uiTheme: UiTheme;
    identity: string | null;
    backgroundBio: string | null;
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
      identity: profile.identity ?? null,
      backgroundBio: profile.backgroundBio ?? null,
      isDefault: profile.isDefault,
      createdAt: profile.createdAt.toISOString(),
    };
  }
}
