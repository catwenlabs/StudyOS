# StudyOS — 跨端协议与接口规范（PROTOCOL.md）

本协议定义在 `packages/protocol` 中，使用 **Zod** 声明并导出 TypeScript 类型，供 `apps/api`（NestJS）、`apps/web`（Next.js）以及未来的移动端 App 共同使用。

---

## 1. `TeachingBlock` v1（9 种核心声明式组件）

服务端严禁返回未经校验的原始 HTML，所有 AI 课堂输出必须归一化为 `TeachingBlock[]`：

```typescript
import { z } from "zod";

export const ExplanationBlockSchema = z.object({
  id: z.string(),
  type: z.literal("explanation"),
  title: z.string().optional(),
  markdown: z.string(),
  ttsText: z.string().optional(), // V2 语音预留
});

export const AnalogyBlockSchema = z.object({
  id: z.string(),
  type: z.literal("analogy"),
  title: z.string(),
  familiarDomain: z.string(), // 例如：乐高 / 篮球 / 咖啡店
  scenario: z.string(),
  mappings: z.array(
    z.object({
      familiar: z.string(),
      target: z.string(),
    })
  ),
});

export const FormulaBlockSchema = z.object({
  id: z.string(),
  type: z.literal("formula"),
  title: z.string().optional(),
  latex: z.string(),
  explanation: z.string(),
});

export const ChartBlockSchema = z.object({
  id: z.string(),
  type: z.literal("chart"),
  title: z.string(),
  chartType: z.enum(["line", "bar", "pie", "scatter"]),
  option: z.record(z.string(), z.unknown()), // ECharts option 子集
  caption: z.string().optional(),
});

export const SocraticPromptBlockSchema = z.object({
  id: z.string(),
  type: z.literal("socratic_prompt"),
  question: z.string(),
  hint: z.string().optional(),
});

export const FeynmanCheckBlockSchema = z.object({
  id: z.string(),
  type: z.literal("feynman_check"),
  prompt: z.string(),
  targetAudience: z.string(), // 例如：“给一个 10 岁小朋友解释”
});

export const QuizBlockSchema = z.object({
  id: z.string(),
  type: z.literal("quiz"),
  questionId: z.string(),
  questionType: z.enum(["single", "multi", "short_answer"]),
  stem: z.string(),
  options: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
      })
    )
    .optional(),
});

export const StoryCardBlockSchema = z.object({
  id: z.string(),
  type: z.literal("story_card"),
  character: z.string(),
  emoji: z.string().optional(),
  title: z.string().optional(),
  narration: z.string(),
  ttsText: z.string().optional(),
});

export const TapChoiceBlockSchema = z.object({
  id: z.string(),
  type: z.literal("tap_choice"),
  questionId: z.string(),
  prompt: z.string(),
  choices: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      emoji: z.string().optional(),
    })
  ),
});

export const TeachingBlockSchema = z.discriminatedUnion("type", [
  ExplanationBlockSchema,
  AnalogyBlockSchema,
  FormulaBlockSchema,
  ChartBlockSchema,
  SocraticPromptBlockSchema,
  FeynmanCheckBlockSchema,
  QuizBlockSchema,
  StoryCardBlockSchema,
  TapChoiceBlockSchema,
]);
```

---

## 2. REST API 契约（`/api/v1`）

### 2.1 认证与账号
- `POST /api/v1/auth/register` — 邮箱、密码、可选邀请码注册（自动创建默认学习者档案）
- `POST /api/v1/auth/login` — 登录返回 `{ accessToken, refreshToken, account }`
- `POST /api/v1/auth/refresh` — 刷新 Access Token
- `GET /api/v1/auth/me` — 获取当前主账号及每日配额使用情况

### 2.2 家庭多学习者档案（Netflix 式切换）
- `GET /api/v1/profiles` — 获取当前账号下所有学习者档案
- `POST /api/v1/profiles` — 创建学习者档案（姓名、头像、`ageBand`、`uiTheme`）
- `PATCH /api/v1/profiles/:profileId` — 更新档案基本信息
- `DELETE /api/v1/profiles/:profileId` — 删除非默认档案
- `GET /api/v1/profiles/:profileId/report` — 家长/个人学习报告（近期会话、掌握度统计、薄弱点、习性画像）

### 2.3 学习目标与学习图谱
- `GET /api/v1/goals` — 获取当前学习者的所有学习目标（Header: `X-Learner-Profile-Id`）
- `POST /api/v1/goals` — 创建学习目标并自动生成 8–15 节点初始图谱
- `GET /api/v1/goals/:goalId/graph` — 获取学习图谱（`nodes[]` + `edges[]` + 掌握度着色信息）
- `POST /api/v1/goals/:goalId/nodes/:nodeId/skip` — 标记“我已会”跳过节点
- `POST /api/v1/goals/:goalId/nodes/:nodeId/expand` — 下钻拆分该节点生成子图节点

### 2.4 D-A-M-P 微课堂与实时交互
- `POST /api/v1/classrooms` — 针对某个 `nodeId` 创建或恢复未完成的微课堂（支持 `LEARN` / `QUICK_REVIEW`）
- `GET /api/v1/classrooms/:sessionId` — 获取课堂状态、历史 `turns[]` 与当前节点信息
- `POST /api/v1/classrooms/:sessionId/respond` — 提交学习者文字回复或点选答案（支持 **SSE 流式返回** 下一批 `TeachingBlock`）
- `POST /api/v1/classrooms/:sessionId/complete` — 主动结算微课堂，生成小结、更新掌握度并触发异步习性蒸馏

### 2.5 习性画像与复习
- `GET /api/v1/habits` — 获取当前学习者的「AI 眼中的学习画像」
- `PATCH /api/v1/habits` — 手动微调兴趣锚点、偏好讲解篇幅或反馈风格
- `GET /api/v1/reviews/today` — 获取今日待复习节点列表（`nextReviewAt <= now`）

---

## 3. SSE 事件流格式（课堂响应）

`POST /api/v1/classrooms/:sessionId/respond` 在 `Accept: text/event-stream` 下依次推送：

| Event Name | Payload | 说明 |
| :--- | :--- | :--- |
| `stage_update` | `{ dampStage, activeStrategy, turnCount, inBacktrack }` | 通知前端当前教学阶段与策略变化 |
| `block` | `TeachingBlock` | 逐个推送校验通过的完整教学块 |
| `mastery_preview` | `{ nodeId, masteryScore, confidence, status }` | 实时反馈节点掌握度变化 |
| `session_completed` | `{ summaryMarkdown, nextRecommendedNodeId }` | 达标自动结算信号 |
| `error` | `{ code, message }` | 错误通知 |
| `done` | `{ turnId }` | 本轮流结束 |
