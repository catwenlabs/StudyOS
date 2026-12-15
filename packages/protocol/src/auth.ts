import { z } from "zod";
import { AgeBandSchema, UiThemeSchema } from "./teaching-block";

export const RegisterRequestSchema = z.object({
  email: z.string().email("请输入有效的邮箱地址"),
  password: z.string().min(8, "密码至少需要 8 位"),
  inviteCode: z.string().optional(),
  defaultProfileName: z.string().min(1).max(32).default("默认学习者"),
  defaultAgeBand: AgeBandSchema.default("YOUNG_ADULT"),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().email("请输入有效的邮箱地址"),
  password: z.string().min(1, "请输入密码"),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const RefreshRequestSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshRequest = z.infer<typeof RefreshRequestSchema>;

export const CreateProfileRequestSchema = z.object({
  name: z.string().min(1, "请输入学习者昵称").max(32),
  avatar: z.string().min(1).max(16).default("🎓"),
  ageBand: AgeBandSchema,
  uiTheme: UiThemeSchema.optional(),
  identity: z.string().max(60).nullable().optional(),
  backgroundBio: z.string().max(200).nullable().optional(),
});
export type CreateProfileRequest = z.infer<typeof CreateProfileRequestSchema>;

export const UpdateProfileRequestSchema = z.object({
  name: z.string().min(1).max(32).optional(),
  avatar: z.string().min(1).max(16).optional(),
  ageBand: AgeBandSchema.optional(),
  uiTheme: UiThemeSchema.optional(),
  identity: z.string().max(60).nullable().optional(),
  backgroundBio: z.string().max(200).nullable().optional(),
});
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

export const LearnerProfileDtoSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  name: z.string(),
  avatar: z.string(),
  ageBand: AgeBandSchema,
  uiTheme: UiThemeSchema,
  identity: z.string().nullable().default(null),
  backgroundBio: z.string().nullable().default(null),
  isDefault: z.boolean(),
  createdAt: z.string(),
});
export type LearnerProfileDto = z.infer<typeof LearnerProfileDtoSchema>;

export const AuthAccountDtoSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  role: z.enum(["USER", "ADMIN"]),
  dailyLlmQuota: z.number(),
  todayLlmCalls: z.number(),
});
export type AuthAccountDto = z.infer<typeof AuthAccountDtoSchema>;

export const AuthResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  account: AuthAccountDtoSchema,
  profiles: z.array(LearnerProfileDtoSchema),
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export const LlmSettingsDtoSchema = z.object({
  llmBaseUrl: z.string(),
  hasApiKey: z.boolean(),
  apiKeyMasked: z.string().nullable(),
  strongModel: z.string(),
  fastModel: z.string(),
  source: z.enum(["account", "env", "demo"]),
});
export type LlmSettingsDto = z.infer<typeof LlmSettingsDtoSchema>;

export const UpdateLlmSettingsRequestSchema = z.object({
  llmBaseUrl: z.string().url("请输入有效的接口地址（如 https://api.deepseek.com/v1）").optional(),
  llmApiKey: z.string().max(300).optional(),
  strongModel: z.string().min(1).max(120).optional(),
  fastModel: z.string().min(1).max(120).optional(),
  clearApiKey: z.boolean().optional(),
});
export type UpdateLlmSettingsRequest = z.infer<typeof UpdateLlmSettingsRequestSchema>;

