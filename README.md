<div align="center">

# 🧠 StudyOS

### AI-powered cross-domain knowledge framework & adaptive micro-classroom.

面向成年学习者的 AI 跨领域知识框架学习系统 —— 先建「大而全」的核心框架，再按需细化章节深挖原理与细节。

[![CI](https://github.com/catwenlabs/StudyOS/actions/workflows/ci.yml/badge.svg)](https://github.com/catwenlabs/StudyOS/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-E0234E?logo=nestjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-10-F69220?logo=pnpm&logoColor=white)

</div>

---

StudyOS 面向需要快速切入陌生行业或学科的成年学习者。相比传统碎片化问答，它先用 MECE 原则为你搭建全局知识图谱与模块依赖关系，再通过分层自适应微课堂（含 D-A-M-P 深度精讲与费曼检验）逐个击破难点，并将个人学习偏好与类比锚点沉淀下来，结合间隔复习长期巩固。

## Why StudyOS?

- 🗺️ **先框架后细节** — 输入陌生主题即可生成 8–12 个 MECE 核心模块与依赖图谱，拒绝盲人摸象。
- 🎯 **分层自适应教学** — 主干模块 3–5 轮快速建立心智模型；细化章节走完整 D-A-M-P 精讲与费曼检验。
- ✨ **富媒体流式课堂** — 通过 SSE 实时流式渲染公式、图表、类比卡片与随堂测验。
- 🔁 **习性沉淀与复习** — 自动记录个人类比锚点并跨主题复用，按 1 / 3 / 7 / 14 天推送 3 分钟快测。
- 🐳 **开箱即用** — 内置运行期同源 API 反代与本地演示模式，支持局域网访问及 Docker Compose 一键部署。

## Features

- **全景知识框架**：支持跳过已知内容、按需对任意模块「细化章节」下钻（最高 60 节点）。
- **双模型路由与初审**：支持 `STRONG_MODEL` / `FAST_MODEL` 分层调用，并内置可开关的 AI 输出初审（超时自动降级放行）。
- **OpenAI 兼容网关**：支持接入 OpenRouter、DeepSeek、OpenAI、Gemini 等任意 OpenAI 兼容接口；未填写 API Key 时自动启用本地演示模式。
- **邀请码与配额控制**：支持通过 `INVITE_CODE` 控制注册开放范围，并配置每日 LLM 调用配额 `DEFAULT_DAILY_LLM_QUOTA`。

## Quick Start

### Docker 生产部署

```sh
git clone https://github.com/catwenlabs/StudyOS.git
cd StudyOS
cp .env.example .env
# 编辑 .env，配置数据库密码、JWT Secret 以及 LLM_BASE_URL / LLM_API_KEY
docker compose -f docker-compose.prod.yml up -d --build
```

### 本地开发

```sh
cp .env.example .env
docker compose up -d
pnpm install && pnpm db:generate && pnpm db:push
pnpm dev
```

访问 Web [`http://localhost:3000`](http://localhost:3000) · API 健康检查 [`http://localhost:4000/api/v1/health`](http://localhost:4000/api/v1/health)。

> [!TIP]
> 未填写 `LLM_API_KEY` 时系统会自动启用本地演示模式，方便先体验完整交互流程。

## How It Works

```mermaid
flowchart LR
    Topic["陌生学科 / 行业主题"] --> Graph["MECE 全景知识框架<br/>(8–12 模块 · 可下钻 60 节点)"]
    Graph --> Class["分层自适应微课堂<br/>(SSE 流式 · D-A-M-P · 费曼检验)"]
    Class --> Memory["习性锚点沉淀 & 1/3/7/14 天快测"]
    Memory --> DB[("PostgreSQL 16 + Prisma")]
    DB --> Graph
```

## Configuration

关键环境变量（完整模板见 [`.env.example`](.env.example)）：

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://studyos:...@localhost:5432/studyos` | PostgreSQL 连接地址 |
| `API_PORT` | `4000` | NestJS API 服务端口 |
| `WEB_ORIGIN` | `http://localhost:3000` | Web 前端源地址 |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | — | JWT 签名密钥（生产环境至少 32 字符） |
| `INVITE_CODE` | 空（开放注册） | Beta 注册邀请码 |
| `DEFAULT_DAILY_LLM_QUOTA` | `200` | 单用户每日 LLM 调用配额 |
| `LLM_BASE_URL` / `LLM_API_KEY` | `https://api.openai.com/v1` | OpenAI 兼容 LLM 网关配置 |
| `STRONG_MODEL` / `FAST_MODEL` | `gpt-4o` / `gpt-4o-mini` | 深度精讲与快速初审模型 |
| `AI_REVIEW_ENABLED` | `true` | 是否启用 AI 输出初审（超时自动放行） |

## Local Development

```sh
pnpm dev        # 同时启动 Web (Next.js) 与 API (NestJS)
pnpm typecheck  # 全仓 TypeScript 类型检查
pnpm test       # 运行 API 单元测试
pnpm build      # Turborepo 全量构建
pnpm db:studio  # 打开 Prisma Studio 查看数据库
```

## Documentation

- [产品需求文档 (PRD)](docs/PRD.md)
- [系统架构](docs/ARCHITECTURE.md)
- [接口协议](docs/PROTOCOL.md)
- [教学方法论引擎](docs/METHODOLOGY_ENGINE.md)

---

<div align="center">

Built with Next.js, NestJS, PostgreSQL and TypeScript.

</div>
