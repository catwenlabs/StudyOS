# StudyOS

面向全年龄段（V1 聚焦 **青年 + 小学儿童**）的自适应 AI 私人导师与可交互学习图谱平台。

## 规格文档
- [产品需求文档（PRD）](./docs/PRD.md)
- [系统与工程架构](./docs/ARCHITECTURE.md)
- [跨端协议与接口规范（TeachingBlock）](./docs/PROTOCOL.md)
- [核心方法论与习性沉淀引擎](./docs/METHODOLOGY_ENGINE.md)

## V1 已完成核心能力
- **账号与 Netflix 式家庭多档案**：邮箱密码 JWT 认证、可选内测邀请码、每日 LLM 调用配额保护、青年/小学双主题一键切换。
- **可交互学习图谱**：输入主题自动生成 8–15 个节点（含前置依赖实线 + 横向关联虚线）；青年模式支持 React Flow 有向依赖图与掌握度着色，小学模式自动切换为闯关冒险地图；支持跳过节点、展开细分子图与跨主题已掌握概念衔接。
- **D-A-M-P 互动微课堂（SSE 流式）**：服务端黑盒状态机（诊断 → 锚定 → 精进 → 迁移验证）、8 大教学策略路由、防伪懂拦截（费曼反向教学）、连续出错降维与堂内前置无缝插补；前端支持 9 种声明式 `TeachingBlock` 渲染（Markdown、类比对照卡、KaTeX 公式、ECharts 图表、苏格拉底追问、费曼检验、随堂测验、小学故事卡、大按钮点选卡）。
- **学习习性沉淀与跨课提效**：每次微课堂结算后自动增量蒸馏 `LearnerHabitProfile`（高接受度教学法、兴趣类比锚点、节奏与反馈偏好、常见卡点），下次开课自动注入，并支持在 `/habits` 中手动微调与锁定。
- **轻量间隔复习与家长报告**：按 1 / 3 / 7 / 14 天阶梯推送「今日待复习」3 分钟快测；家长可在家庭档案页直接查看孩子的成长报告与薄弱节点。

## 本地开发启动

1. 复制环境变量并配置 OpenAI 兼容模型（即使未填真实 Key，系统也内置了本地降级演示模式以便体验完整流程）：
   ```bash
   cp .env.example .env
   ```
2. 启动本地 PostgreSQL：
   ```bash
   docker compose up -d
   ```
3. 安装依赖、生成 Prisma Client 并同步数据库 Schema：
   ```bash
   pnpm install
   pnpm db:generate
   pnpm db:push
   ```
4. 启动前后端热重载：
   ```bash
   pnpm dev
   ```
   - Web 前端：`http://localhost:3000`
   - NestJS API：`http://localhost:4000/api/v1/health`

## 常用校验命令
```bash
pnpm test       # 运行 D-A-M-P 状态机、掌握度/复习算法、习性合并与 TeachingBlock 单元测试
pnpm typecheck  # 全 Monorepo TypeScript 类型检查
pnpm build      # 全量构建 protocol / database / api / web
```
