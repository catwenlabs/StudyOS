# StudyOS

面向成年学习者的 **AI 跨领域知识框架学习系统**。  
先建立「大而全」的统一核心框架，再按需细化章节深挖原理与细节。

## 核心特性

- **全景知识框架**：输入陌生行业或学科，自动生成 8–12 个 MECE 核心模块与依赖图谱，支持跳过已知内容、按需「细化章节」下钻（最高 60 节点）。
- **分层自适应微课堂**：框架主干 3–5 轮快速建心智模型；细化章节走完整 D-A-M-P 深度精讲与费曼检验（SSE 流式渲染公式、图表、类比与测验）。
- **习性沉淀与间隔复习**：课后自动沉淀个人学习偏好与类比锚点，跨主题复用；按 1 / 3 / 7 / 14 天推送 3 分钟快测。
- **开箱即用**：Next.js 15 + NestJS + PostgreSQL 16，内置运行期同源 API 反代，支持局域网访问与 Docker Compose 一键部署。

## 快速开始

### 本地开发

```bash
cp .env.example .env
docker compose up -d
pnpm install && pnpm db:generate && pnpm db:push
pnpm dev
```

访问 Web `http://localhost:3000` · API `http://localhost:4000/api/v1/health`（未填 API Key 时自动启用本地演示模式）。

### Docker 生产部署

```bash
cp .env.example .env
docker compose -f docker-compose.prod.yml up -d --build
```

## 常用命令

```bash
pnpm typecheck  # 类型检查
pnpm test       # 单元测试
pnpm build      # 全量构建
```

## 文档

[PRD](./docs/PRD.md) · [系统架构](./docs/ARCHITECTURE.md) · [接口协议](./docs/PROTOCOL.md) · [教学方法论](./docs/METHODOLOGY_ENGINE.md)
