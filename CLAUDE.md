# CLAUDE.md

商户经营 AI 副驾（Spring Boot 4.2 + Java 21 + React 18 + TS + Vite）。面试展示 → 正在改造为真产品（多租户），实施计划见 `docs/PRODUCT_PLAN.md`（任务级指令以该文档为准）。

## 常用命令

```bash
# 后端（根目录执行；Windows 用 mvnw.cmd）
cd backend && ./mvnw spring-boot:run        # 默认 dev profile（验证码固定 6666）
SPRING_PROFILES_ACTIVE=local ./mvnw spring-boot:run   # 零依赖模式（H2 内存库，无 Redis）
./mvnw test                                  # 跑全部后端测试（改完必跑）

# 前端
cd frontend && npm run dev                   # :5173，/api 代理到 :8080
npm run lint                                 # ESLint，--max-warnings 0
npm run test -- --run                        # vitest 单次运行（改完必跑）
npm run build                                # tsc 类型检查 + vite 构建

# 依赖（仅首次）
docker compose up -d mysql redis
```

- 登录演示账号 `admin / 666666`，dev/local 验证码固定 `6666`。
- 提交前必须两个测试都绿；commit message 结尾加 `Co-Authored-By: Claude Code <noreply@anthropic.com>`。

## 目录约定

```
backend/src/main/java/com/merchantcopilot/
├── controller/      # REST 接口（Auth/Analytics/Conversation/Ai/FileUpload/Share + feedback/rag/sse 子包）
├── service/         # 业务逻辑；租户上下文将放 security/MerchantContext
├── persistence/     # MyBatis Mapper 接口（XML 在 resources/com/merchantcopilot/**/mapper/）
├── security/        # JwtAuthFilter / JwtTokenProvider / 401-403 处理
├── ai/              # ChatModelClient 抽象：OpenAiChatModelClient / DemoChatModelClient
├── config/          # AiProperties、SecurityConfig、多环境 yml 的绑定类
├── dto/ model/ exception/
└── {rag,sse,feedback,memory,aitone,tool,observability}/  # tool 与 observability 现为空壳，按计划处理

frontend/src/
├── api/client.ts    # 所有 HTTP 调用统一走这里（拦截器/401 刷新/重试/竞态取消）
├── pages/           # 路由页面（router/index.tsx 注册）
├── components/      # 通用组件；Can.tsx = 权限组件
├── store/           # Zustand（auth 全局态）
├── constants/       # route.ts / api.ts 等路径常量
└── types/ utils/
```

## 关键约定

- **环境三档**：`local`（H2 零依赖）、`dev`（MySQL+Redis，固定验证码）、`prod`（compose 全栈）。配置在 `application-{profile}.yml`，环境变量见 `.env.example`。
- **AI 降级**：`AI_PROVIDER=none` 用内置演示模型，零配置可跑全流程——任何聊天改动不得破坏演示模型路径。
- **权限**：权限码种在 `backend/sql/init.sql`（`biz_analytics`、`sys_user` 等 14 个）；接口用 `@PreAuthorize("hasAuthority('码')")`，前端用 `<Can>`。
- **数据库**：Flyway 迁移在 `backend/src/main/resources/db/migration/`（新迁移顺延编号）；`backend/sql/init.sql` 是 MySQL 全量种子（compose 首启执行），H2 用 `db/local/schema.sql`——**改表两处都要改**。
- **聊天链路**：SSE 流式 `POST /api/conversations/{id}/messages/stream`，事件在 `dto/ChatEventPayloads`，前端消费在 `pages/chat/useChatStream.ts`，断点续传 `/api/sse/resume`。
- **测试**：后端集成测试在 `backend/src/test/`（H2 + 测试 schema）；前端 `*.test.ts(x)` 与源码同目录。新功能要求测试与代码同 commit。
- **文件行数**（目标 / 硬上限，测试不限）：组件页面 `.tsx` **300 / 500**、Hook 工具 `.ts` **250 / 400**、API 封装 `.ts` **350 / 500**、样式 `.css` **350 / 500**。组件函数体超 200 行先抽自定义 hook 再拆子组件；ESLint `max-lines` 卡硬上限（存量超标文件在 `frontend/.eslintrc.cjs` 豁免，拆分另开任务）。
- **文件行数·后端**：Java 类目标 ≤**300**、硬上限 **500**（测试与 `dto/`、`model/` 豁免）。Service 超 300 先拆职责（如抽取独立组件/子服务），逼近 500 必须拆。机器卡点：Checkstyle 在 `./mvnw test` 的 validate 阶段执行（`FileLength` 500 + `MethodLength` 100，配置在 `backend/config/checkstyle/`，违规即构建失败；`ChatService.stream` 按 T1.1 重写计划定向豁免，见 suppressions.xml）。

## 实施期间

- 开新会话执行任务时：只读 `docs/PRODUCT_PLAN.md` 对应任务章节，不整仓探索。
- 第 1 章「设计冻结」的决策不得在会话中重新讨论；计划外的改动先问用户。
