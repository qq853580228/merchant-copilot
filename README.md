# Merchant Copilot · 商户经营 AI 副驾

> 一个面向「AI 前端 / AI 全栈」面试展示的企业级全栈项目：把商户的经营数据与 AI 对话能力结合起来 —— 登录后既能在**经营分析看板**看销售额 / 利润 / 订单 / 门店 / 商品的实时趋势，也能在 **AI 对话**里让模型基于这些数据给出经营建议。

[![CI](https://github.com/qq853580228/merchant-copilot/actions/workflows/ci.yml/badge.svg)](https://github.com/qq853580228/merchant-copilot/actions/workflows/ci.yml)
![Java](https://img.shields.io/badge/Java-21-ED8B00?logo=openjdk)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.2-6DB33F?logo=springboot)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript)
![License](https://img.shields.io/badge/license-MIT-green)

> 截图占位：看板 / 对话 / 登录 三张图，运行项目后可替换 `docs/screenshots/*.png`。

---

## ✨ 项目亮点

| 维度 | 能力 |
| --- | --- |
| **真实鉴权** | JWT（access 30m / refresh 7d）+ 图片验证码 + RBAC（`@PreAuthorize` 细粒度权限），刷新令牌防重放、401 自动刷新重放不循环 |
| **AI 全栈** | SSE 流式对话、会话上下文（按字符 codePoint 截断避免切坏 emoji）、令牌桶限流、可插拔模型（OpenAI 兼容 / 内置演示模型零配置开箱） |
| **经营看板** | 后端聚合 SQL（同比环比 / 客单价 / 趋势 / 门店 / 商品 / 地域排行）+ 前端 ECharts 可视化，受 `biz_analytics` 权限保护 |
| **前端工程化** | Vite 5 + TS 严格模式 + ESLint + Prettier + Husky + lint-staged + Vitest（31 个单测/组件测试）+ manualChunks 拆包 |
| **企业规范** | 多环境配置（dev / prod）、统一异常处理、全局 401/403 处理、请求信号量并发控制、失败重试退避、同 requestKey 竞态 abort |
| **可部署** | Docker Compose 一键起 MySQL + Redis + 后端 + 前端（nginx SPA 回退），GitHub Actions CI 跑前后端测试与构建 |

---

## 🏗 技术栈

**前端**
- React 18 + TypeScript 5.6 + Vite 5
- Ant Design 5 + ECharts 6（`echarts-for-react`）
- React Router 6（`createBrowserRouter`）+ Zustand 5 + TanStack Query 5
- axios（自定义拦截器：鉴权 / 重试 / 信号量 / 竞态取消 / 401 刷新重放）
- Vitest + Testing Library + jsdom

**后端**
- Spring Boot 4.2 + Java 21 + Spring AI 2.1
- Spring Security + JWT（jjwt）+ MyBatis + Flyway
- Spring AI（OpenAI 兼容 ChatModel，`AI_PROVIDER=none` 时降级内置演示模型）
- Redis（会话 / 限流）、MySQL 8

**基础设施**
- Docker / Docker Compose、nginx（前端 SPA 托管 + `/api` 反代）
- GitHub Actions CI（前端 lint/test/build + 后端 test）

---

## 🧭 架构

```mermaid
flowchart LR
    subgraph Client["浏览器"]
        UI[React SPA<br/>AntD + ECharts]
    end
    subgraph Edge["nginx"]
        FE[静态资源]
        PROXY["/api 反代"]
    end
    subgraph Server["Spring Boot :8080"]
        SEC[Security 过滤器链<br/>JWT / RBAC / 验证码]
        CTRL[Controller<br/>auth / analytics / conversation]
        SVC[Service<br/>聚合 / 限流 / 上下文]
        AI[AI 适配层<br/>Spring AI / 演示模型]
    end
    subgraph Data["数据层"]
        DB[(MySQL 8<br/>Flyway 迁移)]
        KV[(Redis 7)]
    end

    UI --> FE
    UI --> PROXY
    PROXY --> SEC
    SEC --> CTRL
    CTRL --> SVC
    SVC --> DB
    SVC --> KV
    SVC --> AI
    AI -. SSE 流式 .-> CTRL
```

请求链路：浏览器 → nginx（同源 `/api`）→ Spring Security 过滤链（JWT 解析 + 权限加载）→ Controller → Service → MySQL/Redis/AI；AI 回复通过 SSE 流式回推前端，前端按事件增量渲染。

---

## 📁 目录结构

```
merchant-copilot/
├── frontend/                  # React + TS + Vite
│   ├── src/
│   │   ├── api/               # http 客户端（拦截器/刷新/重试）、auth/analytics/sse
│   │   ├── components/        # Can（权限）、MessageBubble、Composer、Sidebar…
│   │   ├── pages/             # Login / Register / Chat / Analytics / NotFound
│   │   ├── router/            # createBrowserRouter + 路由守卫
│   │   ├── store/             # Zustand：auth 全局态
│   │   ├── types/ constants/ utils/
│   │   └── test/              # vitest setup（jest-dom + jsdom polyfill）
│   ├── .env.development       # dev：Vite 代理 /api → :8080，真实鉴权
│   └── .env.production        # prod：同源 /api
├── backend/                   # Spring Boot 4.2 + Java 21
│   ├── src/main/java/com/merchantcopilot/
│   │   ├── controller/        # AuthController / AnalyticsController / ConversationController
│   │   ├── service/           # 鉴权 / 看板聚合 / 对话 / 验证码 / 限流
│   │   ├── security/          # JwtAuthFilter / JwtTokenProvider / 401-403 处理器
│   │   ├── ai/                # ChatModelClient 抽象 + OpenAI / 演示模型实现
│   │   ├── persistence/       # MyBatis Mapper
│   │   └── dto/ model/ exception/ config/
│   ├── src/main/resources/
│   │   ├── application.yml    # 基础配置 + 默认值
│   │   ├── application-dev.yml / application-prod.yml
│   │   └── db/migration/      # Flyway 迁移脚本
│   └── sql/init.sql           # 全量 schema + 演示数据（MySQL initdb / 手动导入）
├── compose.yml                # 当前：MySQL + Redis（见部署章节扩展为全栈）
├── .github/workflows/ci.yml   # CI
└── .env.example               # 环境变量范本
```

---

## 🚀 快速开始

### 前置要求
- Node ≥ 18.18
- JDK 21
- Docker & Docker Compose（方式一/二需要；**方式零不需要**）
- MySQL 8 / Redis 7（仅方式一需要）

### 方式零：零依赖本地体验（无需 Docker / MySQL / Redis）

只想快速看效果、或本机不方便装 Docker 时用这个模式：H2 内存库自动建表播数，验证码存进程内存，关闭 Redis 限流。

```bash
# 1. 后端（:8080）——local profile
cd backend
# Windows PowerShell
$env:SPRING_PROFILES_ACTIVE='local'; .\mvnw.cmd spring-boot:run
# macOS / Linux
SPRING_PROFILES_ACTIVE=local ./mvnw spring-boot:run

# 2. 前端（:5173）
cd frontend
npm install
npm run dev
```

打开 http://localhost:5173 ，用 `admin / 666666` 登录，验证码图片显示固定是 `6666`（local profile 的演示码）。

> 数据保存在内存中，重启后端即恢复初始演示数据；不用于生产。

### 方式一：本地开发（推荐用于二次开发）

```bash
# 1. 只起依赖（MySQL + Redis）—— compose 会在首次启动自动导入 init.sql
docker compose up -d mysql redis

# 2. 后端（:8080，默认 dev profile：验证码固定 6666、自动播种 admin/666666）
cd backend
./mvnw spring-boot:run          # Windows: mvnw.cmd spring-boot:run

# 3. 前端（:5173）
cd frontend
npm install
npm run dev
```

打开 http://localhost:5173 ，Vite 会把 `/api` 代理到 `http://localhost:8080`。

### 方式二：全栈 Docker Compose（一键演示）

一条命令拉起 MySQL + Redis + 后端 + 前端（nginx 托管静态资源并反代 `/api`，含 SSE 流式对话）。

```bash
cp .env.example .env
# 必填：写入 JWT_SECRET（≥64 字符）。PowerShell 快速生成：
#   [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
docker compose up -d --build
# 打开 http://localhost:8080 （FRONTEND_PORT 可改）
```

- 首次启动 MySQL 会自动执行 `backend/sql/init.sql`（schema + 演示数据）。
- 后端启动时播种并统一账号为 `admin / 666666`（仅演示；生产请设 `SEED_ADMIN_ENABLED=false` 并自行创建管理员）。
- 演示使用**真实图片验证码**（登录页看图填写），AI 默认为内置演示模型（`AI_PROVIDER=none`），零配置即可体验全流程。
- 切换真实模型：在 `.env` 设置 `AI_PROVIDER=openai` + `AI_API_KEY` + `AI_BASE_URL` + `AI_MODEL` 后重启后端。

---

## 🔑 默认账号与验证码

启动后 `SEED_ADMIN_ENABLED=true`（默认）会自动播种管理员：

| 项 | 值 | 说明 |
| --- | --- | --- |
| 用户名 | `admin` | 内置超级管理员，拥有全部权限 |
| 密码 | `666666` | 仅开发环境，生产请通过 `SEED_ADMIN_PASSWORD` 覆盖 |
| 开发验证码 | `6666` | `dev`/`local` profile 下 `app.auth.dev-verification-code=6666`，图形验证码固定显示 4 位 `6666` |
| 生产验证码 | 真实图片验证码 | `prod` 下 `dev-verification-code` 置空，走 `/api/auth/captcha` 返回的图片 |

> 全栈 Docker 演示（`docker compose up`）走 `prod` profile：账号统一为 `admin / 666666`，验证码为**真实图片**（看图填写，展示验证码特性）。
> 前端 `VITE_DEMO_AUTH=false`（默认）走真实后端鉴权；设为 `true` 可跳过后端做纯前端联调，**生产必须为 false**。

---

## 🧪 测试与质量

```bash
# 前端
cd frontend
npm run lint        # ESLint，--max-warnings 0
npm run test        # vitest watch
npm run test -- --run   # 单次运行（CI 用）
npm run build       # tsc 类型检查 + vite 构建

# 后端
cd backend
./mvnw test         # 11 个集成/单元测试（鉴权 + 看板聚合 + 对话流）
```

当前覆盖率：前端 **31** 个测试（http 层拦截器全场景 + 3 个组件），后端 **11** 个测试。CI 在每个 push / PR 上跑全量。

---

## ⚙️ 环境变量

完整范本见 [`.env.example`](.env.example)。关键项：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` | localhost 3306 / merchant | 后端数据源 |
| `REDIS_HOST` / `REDIS_PORT` | localhost / 6379 | 后端 Redis |
| `AI_PROVIDER` | `none` | `none`=内置演示模型（零配置）；`openai`=走 OpenAI 兼容接口 |
| `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` | — | 仅 `AI_PROVIDER=openai` 时需要 |
| `JWT_SECRET` | dev 弱密钥 | **全栈 compose / 生产必填**：≥64 字符随机串，缺失则启动失败 |
| `DEV_VERIFICATION_CODE` | dev=6666 | 开发固定图形验证码（4 位），prod 留空走真实随机验证码 |
| `VITE_API_BASE_URL` | dev 空 / prod `/api` | 前端 API 基址，浏览器只读 `VITE_` 前缀 |
| `VITE_DEMO_AUTH` | `false` | 是否跳过真实鉴权 |

---

## 🌐 关键 API

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/auth/captcha` | 公开 | 获取验证码图片 |
| POST | `/api/auth/login` | 公开 | 登录，返回 access/refresh token |
| POST | `/api/auth/refresh` | 公开 | 刷新 access token |
| POST | `/api/auth/register` | 公开 | 注册 |
| GET | `/api/auth/me` | 登录 | 当前用户信息 + 权限 |
| GET | `/api/analytics/**` | `biz_analytics` | 销售额 / 利润 / 订单 / 趋势 / 排行聚合 |
| GET/POST | `/api/conversations/**` | 登录 | 会话与消息 |
| POST | `/api/chat/stream` | 登录 | SSE 流式对话 |

未登录访问受保护接口 → `401`；已登录但无权限 → `403`（由 `RestAuthenticationEntryPoint` / `RestAccessDeniedHandler` 统一返回 JSON，而非 500）。

---

## 🖼 设计

看板与对话页遵循统一的企业级设计语言（颜色 / 字体 / 间距 / 图表风格），设计方案见 `docs/design/`（Task 19/20 产出）。截图占位：

- `docs/screenshots/dashboard.png` — 经营分析看板
- `docs/screenshots/chat.png` — AI 对话
- `docs/screenshots/login.png` — 登录页

---

## 📄 License

MIT
