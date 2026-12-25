# Merchant Copilot · 商户经营 AI 副驾

> 面向商户经营场景的全栈 AI 应用：登录后既能在**经营分析看板**看销售额 / 利润 / 订单 / 门店 / 商品趋势，也能在 **AI 对话**里让模型基于经营数据给出建议，还配备知识库、经营预警、数据导入与后台管理。

[![CI](https://github.com/qq853580228/merchant-copilot/actions/workflows/ci.yml/badge.svg)](https://github.com/qq853580228/merchant-copilot/actions/workflows/ci.yml)
![Java](https://img.shields.io/badge/Java-21-ED8B00?logo=openjdk)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.2-6DB33F?logo=springboot)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript)
![License](https://img.shields.io/badge/license-MIT-green)

---

## 📸 截图

| | |
| --- | --- |
| <img src="docs/screenshots/ScreenShot_2026-12-18_124412_167.png" alt="登录页" width="400"/> <p align="center">登录页</p> | <img src="docs/screenshots/ScreenShot_2026-12-18_124726_835.png" alt="注册页" width="400"/> <p align="center">注册页</p> |
| <img src="docs/screenshots/wechat_longscreenshot_2026-12-18_124425_919.png" alt="经营分析看板" width="400"/> <p align="center">经营分析看板</p> | <img src="docs/screenshots/ScreenShot_2026-12-18_124351_135.png" alt="AI 对话" width="400"/> <p align="center">AI 对话</p> |
| <img src="docs/screenshots/ScreenShot_2026-12-18_124551_934.png" alt="admin 用户管理" width="400"/> <p align="center">admin 用户管理</p> | <img src="docs/screenshots/ScreenShot_2026-12-18_124737_539.png" alt="admin 审计日志" width="400"/> <p align="center">admin 审计日志</p> |
| <img src="docs/screenshots/ScreenShot_2026-12-18_124625_320.png" alt="知识库" width="400"/> <p align="center">知识库</p> | <img src="docs/screenshots/ScreenShot_2026-12-18_124716_963.png" alt="预警与通知" width="400"/> <p align="center">预警与通知</p> |
| <img src="docs/screenshots/ScreenShot_2026-12-18_124831_075.png" alt="设置 · 个人资料" width="400"/> <p align="center">设置 · 个人资料</p> | <img src="docs/screenshots/ScreenShot_2026-12-18_125007_112.png" alt="数据导入" width="400"/> <p align="center">数据导入</p> |
| <img src="docs/screenshots/wechat_longscreenshot_2026-12-18_124530_212.png" alt="数据导入（长图）" width="400"/> <p align="center">数据导入（长图）</p> | <img src="docs/screenshots/wechat_longscreenshot_2026-12-18_124616_156.png" alt="数据导入（长图）" width="400"/> <p align="center">数据导入（长图）</p> |

---

## ✨ 项目亮点

| 维度 | 能力 |
| --- | --- |
| **真实鉴权** | JWT（access 30m / refresh 7d）+ 图片验证码 + RBAC（`@PreAuthorize` 细粒度权限），刷新令牌防重放、401 自动刷新重放不循环；登录失败 5 次 Redis 锁定 10 分钟，审计日志落库（`sys_audit_log`） |
| **AI 全栈** | SSE 流式对话 + tool_calls 工具调用循环（工具事件独立下发）、SSE 断点续传、会话上下文按 codePoint 截断、令牌桶限流、可插拔模型（OpenAI 兼容 / 内置演示模型零配置开箱） |
| **RAG 知识库** | 文档上传 + 向量检索，对话可检索注入；知识库前端支持上传与搜索 |
| **经营看板** | 后端聚合 SQL（同比环比 / 客单价 / 趋势 / 门店 / 商品 / 地域排行）+ 前端 ECharts 可视化，受 `biz_analytics` 权限保护 |
| **经营周边** | 经营预警（Alert）、通知中心、商户数据导入、会话分享页、消息附件与 AI 回复反馈 |
| **可观测性** | ChatMetrics 真实埋点（对话耗时 / 令牌统计）+ Spring Boot actuator 暴露 metrics |
| **前端工程化** | Vite 5 + TS 严格模式 + ESLint + Prettier + Husky + lint-staged + Vitest + Testing Library + manualChunks 拆包 |
| **企业规范** | 多环境配置（dev / local / prod）、统一异常处理、全局 401/403 处理、请求信号量并发控制、失败重试退避、同 requestKey 竞态 abort |
| **移动端适配** | `responsive.css` 三档断点（960 / 800 / 600px）：小屏自动切换顶栏 + 抽屉侧边栏，欢迎页 / 消息流 / 输入区逐档收紧 |
| **可部署** | Docker Compose 一键起 PostgreSQL + Redis + 后端 + 前端（nginx SPA 回退），GitHub Actions CI 跑前后端测试与构建 |

---

## 🏗 技术栈

**前端**
- React 18 + TypeScript 5.6 + Vite 5
- Ant Design 5 + ECharts（`echarts-for-react`）
- React Router 6（`createBrowserRouter`）+ Zustand 5 + TanStack Query 5
- axios（自定义拦截器：鉴权 / 重试 / 信号量 / 竞态取消 / 401 刷新重放）
- Vitest + Testing Library + jsdom

**后端**
- Spring Boot 4.2 + Java 21
- Spring Security + JWT（jjwt）+ MyBatis + Flyway（迁移至 V14）
- Spring AI（OpenAI 兼容 ChatModel，`AI_PROVIDER=none` 时降级内置演示模型）
- Redis（会话 / 限流 / 登录失败锁定）、PostgreSQL 16、H2（local/test 内存库，PostgreSQL 兼容模式）

**基础设施**
- Docker / Docker Compose、nginx（前端 SPA 托管 + `/api` 反代）
- GitHub Actions CI（前端 lint/test/build + 后端 test）
- Spring Boot actuator（metrics 可观测）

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
        SEC[Security 过滤器链<br/>JWT / RBAC / 验证码 / 登录锁定]
        CTRL[Controller<br/>auth / conversation / ai / analytics<br/>alert / share / admin / import]
        SVC[Service<br/>聚合 / 限流 / 上下文 / 审计]
        AI[AI 适配层<br/>Spring AI / 演示模型]
    end
    subgraph Data["数据层"]
        DB[(PostgreSQL 16<br/>Flyway 迁移)]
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

请求链路：浏览器 → nginx（同源 `/api`）→ Spring Security 过滤链（JWT 解析 + 权限加载）→ Controller → Service → PostgreSQL/Redis/AI；AI 回复通过 SSE 流式回推前端（含 tool_calls 工具事件），前端按事件增量渲染。

---

## 📁 目录结构

```
merchant-copilot/
├── frontend/                  # React + TS + Vite
│   ├── src/
│   │   ├── api/               # http 客户端（拦截器/刷新/重试）、auth/analytics/sse
│   │   ├── components/        # Can（权限）、MessageBubble、Composer、Sidebar…
│   │   ├── pages/             # Login / Register / Chat / Knowledge / Analytics
│   │   │                      # Alert / DataImport / Settings / Shared / admin…
│   │   ├── router/            # createBrowserRouter + 路由守卫
│   │   ├── store/             # Zustand：auth 全局态
│   │   ├── styles/            # tokens / layout / sidebar / responsive（960/800/600 断点）等
│   │   ├── types/ constants/ utils/
│   │   └── test/              # vitest setup（jest-dom + jsdom polyfill）
│   ├── .env.development       # dev：Vite 代理 /api → :8080，真实鉴权
│   └── .env.production        # prod：同源 /api
├── backend/                   # Spring Boot 4.2 + Java 21
│   ├── src/main/java/com/merchantcopilot/
│   │   ├── controller/        # Auth / Conversation / Ai / Analytics / Alert
│   │   │                      # Notification / Share / FileUpload / MerchantImport
│   │   │                      # AdminUser / AdminAuditLog / ApiExceptionHandler
│   │   ├── service/           # 鉴权 / 看板聚合 / 对话 / RAG / 审计 / 限流
│   │   ├── security/          # JwtAuthFilter / JwtTokenProvider / 401-403 处理器
│   │   ├── ai/                # ChatModelClient 抽象 + OpenAI / 演示模型实现
│   │   ├── observability/     # ChatMetrics 对话埋点
│   │   ├── persistence/       # MyBatis Mapper
│   │   └── dto/ model/ exception/ config/
│   ├── src/main/resources/
│   │   ├── application.yml    # 基础配置 + 默认值
│   │   ├── application-dev.yml / application-local.yml / application-prod.yml
│   │   └── db/migration/      # Flyway 迁移脚本（至 V14，含 sys_audit_log）
│   └── sql/init.sql           # 全量 schema + 演示数据（PostgreSQL 手动导入 / 容器 initdb）
├── docs/                      # 产品计划 / 任务卡 / 性能笔记
├── compose.yml                # PostgreSQL + Redis + 后端 + 前端 全栈
├── .github/workflows/ci.yml   # CI
├── .env.example               # Compose / 后端环境变量范本
└── frontend/.env.example      # 前端 VITE_ 变量范本
```

---

## 🚀 快速开始

### 前置要求
- Node ≥ 18.18
- JDK 21
- Docker & Docker Compose（方式一/二需要；**方式零不需要**）
- PostgreSQL 16 / Redis 7（仅方式一需要）

### 方式零：零依赖本地体验（无需 Docker / PostgreSQL / Redis）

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
# 1. 只起依赖（PostgreSQL + Redis）—— compose 会在首次启动自动导入 init.sql
docker compose up -d postgres redis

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

一条命令拉起 PostgreSQL + Redis + 后端 + 前端（nginx 托管静态资源并反代 `/api`，含 SSE 流式对话）。

```bash
cp .env.example .env
# 必填：写入 JWT_SECRET（≥64 字符）。PowerShell 快速生成：
#   [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
docker compose up -d --build
# 打开 http://localhost:8080 （FRONTEND_PORT 可改）
```

- 首次启动 PostgreSQL 会自动执行 `backend/sql/init.sql` 与 `backend/sql/init_rag_sse.sql`（schema + 演示数据）。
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
> 登录失败 5 次触发账号锁定 10 分钟（Redis 计数），全部登录动作写入 `sys_audit_log` 审计表，可在后台管理页查询。

---

## 🧪 测试与质量

```bash
# 后端
cd backend && ./mvnw test              # 全量测试（阶段收官时人工跑）
cd backend && ./mvnw -q -o compile     # 离线快速编译

# 前端
cd frontend && npm run lint            # ESLint，--max-warnings 0
cd frontend && npx tsc --noEmit        # 类型检查
cd frontend && npm run test -- --run   # Vitest 全量
cd frontend && npm run build           # tsc + vite（收尾时人工跑）
```

---

## ⚙️ 环境变量

**根目录 `.env.example`（Compose + 后端）**

| 变量 | 说明 |
| --- | --- |
| `POSTGRES_*` / `REDIS_PORT` / `FRONTEND_PORT` | Compose 拓扑与端口 |
| `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` | 后端数据源（Compose 内指向 postgres 容器） |
| `JWT_SECRET` | JWT 签名密钥，全栈 compose / 生产必填（≥64 字符） |
| `SEED_ADMIN_ENABLED` / `SEED_ADMIN_PASSWORD` | 演示管理员播种开关与密码 |
| `AI_PROVIDER` / `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` | 模型接入：`none`（演示模型）/ `openai`（OpenAI 兼容） |
| `VITE_API_BASE_URL` | 前端 API 地址，通常留空走代理/同源 |

**`frontend/.env.example`（浏览器可读）**

| 变量 | 说明 |
| --- | --- |
| `VITE_API_BASE_URL` | API 基础地址；dev 留空走 Vite 代理，勿重复写 `/api` 前缀 |
| `VITE_DEMO_AUTH` | `true` 时前端登录不调后端，直接写模拟登录态（独立联调用），默认 `false` |

> 浏览器只能读取 `VITE_` 前缀配置，**禁止**在前端环境变量里放模型 Key。

---

## 🌐 关键 API

按 Controller 分组（路径详见各 Controller 源码）：

| 领域 | Controller | 能力 |
| --- | --- | --- |
| 认证 | `AuthController` | 登录（验证码 + 失败锁定）、刷新令牌、登出、注册 |
| 对话 | `ConversationController` | SSE 流式对话（含 tool_calls 事件）、历史会话、断点续传 |
| AI | `AiController`（`/api/ai`） | 模型调用入口 |
| 知识库 | `rag.controller.RagController`（`/api/rag`） | 知识库上传 / 检索（RAG） |
| 分析 | `AnalyticsController` | 看板聚合查询（`biz_analytics` 权限） |
| 预警 / 通知 | `AlertController` / `NotificationController` | 经营预警与通知 |
| 分享 | `ShareController` | 会话公开分享页 |
| 上传 | `FileUploadController` | 消息附件 / 知识库文件上传 |
| 导入 | `MerchantImportController` | 商户经营数据导入 |
| 后台 | `AdminUserController` / `AdminAuditLogController` | 用户管理、审计日志查询 |
| 可观测 | Spring Boot actuator | `/actuator/metrics` 暴露 ChatMetrics 等指标 |

---

## 📱 移动端适配

- `frontend/src/styles/responsive.css` 三档断点：**960px**（收紧侧边栏）→ **800px**（桌面侧边栏隐藏，切换顶栏 + 抽屉）→ **600px**（顶栏、欢迎页、消息流、输入区逐档收紧）。
- 人工验收基准：375px 宽下聊天 / 知识库 / 分析三页可正常浏览与操作。

---

## 📄 License

MIT
