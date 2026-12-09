# StudyOS — 系统与工程架构（ARCHITECTURE.md）

## 1. 架构核心原则

1. **API-First 跨端解耦**：Web 前端（Next.js）只负责无状态渲染与交互，**零核心教学逻辑留在前端**。所有业务、方法论状态机、Prompt 拼装与数据访问全部封装在独立后端（NestJS），未来 iOS / Android / Flutter App 直接复用同一套 REST + SSE 接口与 `TeachingBlock` 协议。
2. **服务端黑盒护城河**：核心方法论（D-A-M-P 状态机、8 策略路由、防伪懂规则、Prompt 动态拼装）严格运行在服务端，前端只接收经过 Zod 校验的声明式 `TeachingBlock[]`。
3. **V1 基础设施极简**：首版仅依赖 **Next.js Web + NestJS API + PostgreSQL** 三件套，避免过早引入 MinIO、Redis、NATS 或 pgvector 带来额外运维负担。

---

## 2. 技术栈锁定

| 层级 | 技术选型 | 说明 |
| :--- | :--- | :--- |
| **包管理与 Monorepo** | pnpm workspace + Turborepo | 统一管理前后端与共享协议包 |
| **Web 前端** | Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui | 响应式 Web；通过 CSS Theme Token 区分青年/小学皮肤 |
| **独立后端 API** | NestJS + TypeScript + Zod | 模块化后端，提供 REST + SSE 接口 |
| **ORM 与数据库** | Prisma ORM + PostgreSQL 16 | 强类型数据访问、清晰迁移管理 |
| **图谱与富媒体渲染** | React Flow（图谱）+ KaTeX（公式）+ ECharts（图表） | 青年模式核心可视化能力 |
| **LLM 网关** | OpenAI 兼容 SDK（`STRONG_MODEL` / `FAST_MODEL`） | 环境变量自由切换 OpenRouter / DeepSeek / OpenAI / Gemini 等 |
| **认证与配额** | JWT（Access + Refresh）+ bcrypt + 邀请码 + 每日配额计数 | 轻量安全，适配 Web 与未来 App |
| **本地与生产部署** | Docker Compose（开发仅起 Postgres，生产全容器化） | 本地 pnpm 热重载，生产一键部署 |

---

## 3. Monorepo 目录结构

```text
StudyOS/
├── apps/
│   ├── api/                         # NestJS 独立后端服务（REST + SSE）
│   │   └── src/
│   │       ├── modules/
│   │       │   ├── auth/            # 注册、登录、JWT、邀请码校验
│   │       │   ├── profiles/        # 家庭多学习者档案、家长视图
│   │       │   ├── goals/           # 学习目标与学习图谱管理
│   │       │   ├── classroom/       # D-A-M-P 微课堂会话与 SSE 流
│   │       │   ├── mastery/         # 掌握度、证据与间隔复习计算
│   │       │   ├── habits/          # 课后习性蒸馏与画像读写
│   │       │   └── ai/              # OpenAI 兼容网关与每日配额控制
│   │       └── common/              # Guards、Filters、Interceptors
│   └── web/                         # Next.js 前端应用
│       └── src/
│           ├── app/                 # App Router 页面
│           ├── components/
│           │   ├── blocks/          # TeachingBlock 9 大声明式渲染器
│           │   ├── graph/           # 青年学习图谱 & 小学闯关地图
│           │   └── layout/          # 主题切换与档案切换壳层
│           └── lib/                 # API Client、SSE Client、Auth Helper
├── packages/
│   ├── protocol/                    # 共享 Zod Schema：TeachingBlock、API DTO、SSE Events
│   └── database/                    # Prisma Schema、Migrations、PrismaClient 导出
├── docs/                            # 正式规格文档
├── docker-compose.yml               # 本地开发用（PostgreSQL）
├── docker-compose.prod.yml          # 生产全容器化部署（Web + API + PostgreSQL）
├── pnpm-workspace.yaml
└── turbo.json
```

---

## 4. 数据模型设计（Prisma 核心表）

1. **账号与学习者档案**
   - `Account`：`id`, `email`, `passwordHash`, `role` (`USER` | `ADMIN`), `dailyTokenQuota`, `createdAt`
   - `LearnerProfile`：`id`, `accountId`, `name`, `avatar`, `ageBand` (`EARLY_CHILDHOOD` | `CHILD` | `TEEN` | `YOUNG_ADULT` | `ADULT` | `SENIOR`), `uiTheme` (`YOUTH` | `CHILD`), `isDefault`, `createdAt`
   - `DailyUsage`：`id`, `accountId`, `date` (YYYY-MM-DD), `llmCalls`, `inputTokens`, `outputTokens`
2. **学习目标与学习图谱**
   - `LearningGoal`：`id`, `profileId`, `title`, `objective`, `targetLevel`, `status` (`ACTIVE` | `COMPLETED` | `ARCHIVED`), `createdAt`
   - `KnowledgeNode`：`id`, `goalId`, `parentNodeId` (可选，用于下钻展开), `title`, `summary`, `difficulty` (1–5), `orderIndex`, `status` (`NOT_STARTED` | `IN_PROGRESS` | `NEEDS_REVIEW` | `MASTERED` | `SKIPPED`), `masteryScore` (0–100), `confidence` (0–1), `reviewStage` (0–4), `nextReviewAt`, `lastStudiedAt`
   - `KnowledgeEdge`：`id`, `goalId`, `sourceNodeId`, `targetNodeId`, `edgeType` (`PREREQUISITE` | `RELATED`), `label`
3. **D-A-M-P 微课堂与证据链（只追加事件）**
   - `ClassroomSession`：`id`, `profileId`, `goalId`, `nodeId`, `mode` (`LEARN` | `QUICK_REVIEW`), `dampStage` (`DIAGNOSE` | `ANCHOR` | `MASTER` | `PROVE` | `COMPLETED`), `activeStrategy`, `turnCount`, `consecutiveErrors`, `inBacktrack`, `backtrackTopic`, `summaryMarkdown`, `status` (`ACTIVE` | `PAUSED` | `COMPLETED`), `startedAt`, `completedAt`
   - `ClassroomTurn`：`id`, `sessionId`, `turnIndex`, `role` (`TUTOR` | `LEARNER` | `SYSTEM`), `rawText`, `blocksJson` (`TeachingBlock[]`), `strategyUsed`, `dampStage`, `createdAt`
   - `LearningEvent`：`id`, `profileId`, `sessionId`, `nodeId`, `eventType`, `payloadJson`, `createdAt`（只追加，不修改）
   - `LearningEvidence`：`id`, `profileId`, `nodeId`, `sessionId`, `dimension` (`CONCEPT` | `EXPLAIN` | `APPLY` | `TRANSFER`), `score` (0–100), `confidence` (0–1), `misconceptionTag`, `strategyUsed`, `createdAt`
4. **跨课学习习性画像**
   - `LearnerHabitProfile`：`id`, `profileId` (unique), `preferredStrategiesJson` (string[]), `interestAnchorsJson` (string[]), `pacePreference` (`CONCISE` | `BALANCED` | `DETAILED`), `feedbackStyle` (`ENCOURAGING` | `DIRECT` | `PLAYFUL`), `commonPitfallsJson` (string[]), `summaryForUser`, `userOverridesJson`, `updatedAt`

---

## 5. 认证与安全边界

- **注册保护**：当环境变量 `INVITE_CODE` 非空时，注册接口强制校验邀请码。
- **鉴权头**：所有业务接口携带 `Authorization: Bearer <accessToken>`，并在请求头或路径中明确当前操作的 `X-Learner-Profile-Id`（服务端校验该 Profile 归属于当前 Account）。
- **配额保护**：每次调用 LLM 前检查 `DailyUsage.llmCalls < Account.dailyTokenQuota`，超限返回 `429 Too Many Requests`。
- **Prompt 隔离**：所有核心教学提示词与状态机规则仅存在于 `apps/api`，不暴露任何调试 Prompt 到生产响应中。
