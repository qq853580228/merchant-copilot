# Merchant Copilot 真产品实施计划（Token 最优版）

> 用法：每个任务开一个**全新会话**，开场只发一句话：
> `读 docs/PRODUCT_PLAN.md，执行任务 T0.1，只读本任务章节，不要通读仓库。`
> 任务完成后勾选进度看板并提交 git，下个任务开新会话。
> 本文件按「文件重叠聚类 + 地基先行」排序，使同一批文件只被探索一次。

---

## 0. 完成定义（DoD）

换一个陌生商户注册后：能导入自己的 Excel 数据 → 看到自己的看板 → 与 AI 对话查询自己的数据 → 看不到任何他人数据 → 可导出报表。全功能清单见进度看板。

---

## 1. 全局设计冻结（只在涉及会话读取，禁止重新讨论）

以下决策已定，实现时**不得更改**，避免会话间反复论证：

### 1.1 多租户模型
- `sys_user` 增加 `merchant_id BIGINT NULL`；`NULL` = 平台管理员（可看全部，仅 admin 使用）。
- 新表 `sys_merchant(id, name, status, created_at)`。
- 所有 `biz_*` 业务表（`biz_sales_daily`、`biz_store`、`biz_product` 等）增加 `merchant_id BIGINT NOT NULL`。
- 注册流程：`POST /api/auth/register` → 事务内创建 `sys_merchant` + `sys_user(merchant_id=新id)` + 默认角色 `operator` 权限。
- 租户上下文：`JwtAuthFilter` 解析 token 后将 `merchantId` 放入 `SecurityContext` 的 principal attribute；`MerchantContext.current()` 静态读取（仿 `UserContext` 模式，若无则新建）。
- 所有 analytics SQL 第一个过滤条件即 `merchant_id = #{merchantId}`；`MerchantContext` 为 null（平台管理员显式传 `merchantId=null` 时）不过滤——仅 `/api/analytics` 且 admin 可走此分支，普通用户必有值。

### 1.2 数据导入格式（Excel）
- 模板列（表头固定，第 1 行）：`日期,门店名称,商品名称,数量,销售额,成本`；日期 `yyyy-MM-dd`；金额单位元。
- 后端：Apache POI 读 `.xlsx`；逐行校验（日期/数字/必填），**合法行入库、错误行跳过**，响应返回 `{inserted, errors:[{row, reason}]}`；按批次 `biz_import_batch(id, merchant_id, filename, inserted, error_count, errors_json, created_by, created_at)` 记录，整批一个事务。
- 门店/商品按名称匹配，不存在则以该 merchant_id 下新建。
- 接口：`GET /api/merchant/import/template`（返回 xlsx 模板）、`POST /api/merchant/import`（multipart）、`GET /api/merchant/imports`（历史，分页）。
- 权限码：复用 `biz_sales`（导入归销售数据管理），在 `AnalyticsController` 之外新增 `MerchantImportController`，类级 `@PreAuthorize("hasAuthority('biz_sales')")`。

### 1.3 Demo 模式
- `SEED_DEMO_ENABLED=true`（local/dev 默认 true，prod false）时，启动播种 `sys_merchant(id=1, name='演示商户')` + 打上 `merchant_id=1` 的演示数据 + admin 用户 `merchant_id=1`。
- 演示路径与真实路径完全一致，不写 if 分支绕过租户过滤。

### 1.4 Tool Calling
- 注册 4 个工具（Spring AI `@Tool` 或自研 registry 二选一，**优先 Spring AI 原生 `@Tool`**，删除空壳 `tool/` 包）：
  - `get_sales_summary(date_from, date_to)` → `AnalyticsService.summary`
  - `get_sales_trend(date_from, date_to)` → `AnalyticsService.trend`
  - `get_store_ranking(date_from, date_to)` → `AnalyticsService.stores`
  - `get_product_ranking(date_from, date_to)` → `AnalyticsService.products`
- 工具方法从 `MerchantContext` 取租户，**不允许模型传 merchantId**。
- 流式链路：`ChatService` 流式循环中遇 `tool_calls` → 执行 → 工具结果以 `role=tool` 追加 → 再次请求模型 → 继续流出。SSE 增加 `tool_call` 事件类型（`ChatEventPayloads`），前端 `useChatStream.ts` 只做静默处理（不渲染或折叠展示）。

### 1.5 其余 API 契约（冻结）
- `PUT /api/auth/password` `{oldPassword, newPassword}`（登录态，校验旧密码）。
- `GET/PUT /api/auth/profile` `{displayName}`。
- `GET /api/admin/users?page&size`、`PUT /api/admin/users/{id}/roles` `{roleCodes}`、`PUT /api/admin/users/{id}/status` `{enabled}` — 类级 `@PreAuthorize("hasAuthority('sys_user')")`。
- `GET /api/admin/roles` — `@PreAuthorize("hasAuthority('sys_role')")`。
- 预警：表 `biz_alert_rule(id, merchant_id, metric[summary|trend], threshold, direction[lt|gt], enabled, created_at)`；`biz_notification(id, merchant_id, title, body, read, created_at)`。检查时机：导入完成 & 登录后懒检查（同步方法，不做调度器）。接口：`/api/merchant/alerts` CRUD + `GET /api/merchant/notifications` + `POST /api/merchant/notifications/read-all`。
- 导出：纯前端实现（CSV 由已聚合的 react-query 数据转换；PNG 用 ECharts `getDataURL`），**不加后端接口**。

### 1.6 技术约束
- 导入用 POI（加 `org.apache.poi:poi-ooxml`）；导出不加新依赖；预警不加调度框架（Spring `@Scheduled` 也不加，懒检查即可）。
- 每个任务必须：新增/修改的测试与代码同 commit；`./mvnw test` 与 `npm run test -- --run` 全绿才勾选。

---

## 2. 任务清单

> 预估 = 该任务单会话的 token 量级（含返工缓冲）。标注 🔺 的任务与前一任务文件高度重叠，**必须连续执行、中间不开新话题**。

### 阶段 0：地基（多租户 + 数据导入）

#### T0.1 数据库与模型租户化 🔺
- **改动**：`backend/sql/init.sql`、`src/main/resources/db/migration/V9__merchant_tenant.sql`、`db/local/schema.sql`、`model/SysUser.java`、新增 `model/SysMerchant.java`、`persistence/SysUserMapper.java`、`persistence/AnalyticsMapper.java`（仅加列不改逻辑）、`service/AdminDataSeeder.java`
- **要点**：V9 含 `sys_merchant` 建表、全部 `biz_*` 与 `sys_user` 加 `merchant_id`、回填 `=1`、播种演示商户（local schema 同步）。
- **验收**：`./mvnw test` 绿（此时尚无查询过滤改动）。
- **预估**：30~50 万

#### T0.2 注册建商户 + 租户上下文 🔺
- **改动**：`AuthService.java`、`RegisterRequest`、`JwtAuthFilter.java`、新增 `security/MerchantContext.java`、`SecurityConfig.java`（如需）
- **要点**：注册事务建商户；登录/token 中带 merchantId；过滤器写入上下文。
- **验收**：新增单测：注册后 `sys_user.merchant_id` 非空；token 解析后 `MerchantContext` 有值。
- **预估**：30~50 万

#### T0.3 Analytics 查询全部接入租户过滤 🔺（与 T0.1/T0.2 同批文件）
- **改动**：`AnalyticsMapper.java`（5 个 SQL）、`AnalyticsService.java`、`AnalyticsController.java`、`service/ConversationService.java`（如 AI 上下文取数涉及）、测试 `ChatServiceTest` / 集成测试的种子数据
- **要点**：每条 SQL 首条件 `merchant_id = #{merchantId}`；平台管理员 null 分支。
- **验收**：新增集成测试：两个商户数据互不可见（核心测试，必写）。
- **预估**：40~70 万

#### T0.4 Excel 导入（后端）
- **改动**：`pom.xml`（poi-ooxml）、新增 `controller/MerchantImportController.java`、`service/ImportService.java`、`persistence/ImportMapper.java`、`model/BizImportBatch.java`、`ApiExceptionHandler`（ multipart 异常）、V10 迁移（`biz_import_batch`）
- **要点**：按 1.2 契约；模板生成用 POI 空工作簿 + 表头行。
- **验收**：单测：合法 3 行 + 非法 1 行 → inserted=3、errors 含行号；非法日期不入库。
- **预估**：50~80 万

#### T0.5 导入前端页
- **改动**：新增 `pages/DataImportPage.tsx`、`router/index.tsx`、`api/client.ts`、`constants/route.ts`、侧边栏入口（`ConversationSidebar` 或布局组件）
- **要点**：antd Upload + 模板下载按钮 + 结果回执表格（inserted/errors）+ 导入历史 Table（react-query）。
- **验收**：`npm run test -- --run` + 手动走通：下载模板 → 填数据 → 上传 → 看板数据变化。
- **预估**：30~50 万

### 阶段 1：产品闭环

#### T1.1 Tool Calling（删空壳）
- **改动**：删除 `tool/` 整包；`ChatService.java`（流式 tool_calls 分支）、`ChatEventPayloads.java`、`OpenAiChatModelClient.java`（如需暴露 tool_calls）、`DemoChatModelClient.java`（演示模型返回假 tool_calls 或跳过）、前端 `useChatStream.ts`（新事件静默处理）、测试
- **要点**：按 1.4 契约；演示模型（`AI_PROVIDER=none`）直接返回固定答案不走工具，保证零配置演示不破。
- **验收**：集成测试：对话中问"上个月销售额"→ 工具被调用 → 回答含真实聚合数；SSE 事件序列断言。
- **预估**：70~120 万（本计划最大单任务）

#### T1.2 改密 + 个人设置页
- **改动**：`AuthController.java`、`AuthService.java`、前端新增 `pages/SettingsPage.tsx`、`router/index.tsx`（启用已有 `ROUTE_PATH.settings`）、`api/client.ts`
- **要点**：按 1.5 契约；设置页含改密 + 显示名，antd Form。
- **验收**：后端单测（旧密码错误拒绝）；前端手动走通。
- **预估**：30~50 万

#### T1.3 管理接口 + 真实 @PreAuthorize
- **改动**：新增 `controller/AdminUserController.java`、`service/AdminUserService.java`、`persistence/SysRoleMapper.java`（如缺）、`SysUserMapper`（分页/改角色）、`AnalyticsController` 外补 `@PreAuthorize`（Conversation/Share/FileUpload 按 1.5 意图补 `ai_conversation` 等）
- **要点**：按 1.5 契约；角色仅 `admin`/`operator` 两枚，不做权限勾选 UI（后端先全）。
- **验收**：集成测试：operator 调 admin 接口 → 403；admin → 200。
- **预估**：40~70 万

#### T1.4 管理后台前端 + 看板导出
- **改动**：新增 `pages/admin/UsersPage.tsx`、`router/index.tsx`（路由守卫按 `sys_user` 权限）、`pages/analytics/AnalyticsPage.tsx`（导出按钮）、新增 `utils/exportCsv.ts`
- **要点**：用户表 + 角色 Select + 启用开关；导出 CSV（趋势+排行）+ PNG（`chartRef.getDataURL()`）。
- **验收**：`<Can>` 终于在生产代码出现（替换掉仅测试使用的局面）；手动走通导出。
- **预估**：40~60 万

### 阈段 2：管理与运营

#### T2.1 预警规则 + 站内通知
- **改动**：V11 迁移（1.5 两表）、新增 `controller/AlertController.java`、`NotificationController.java`、`service/AlertService.java`（导入后 + 登录后懒检查）、`AuthService`（登录触发）、前端新增 `pages/AlertPage.tsx` + 顶栏通知铃铛组件、`api/client.ts`
- **要点**：规则仅对 `summary` 总销售额做阈值（指标先做 1 个，架构留 metric 字段）。
- **验收**：单测：低于阈值 → 生成通知；已读状态持久化。
- **预估**：50~80 万

#### T2.2 RAG 知识库前端
- **改动**：前端新增 `pages/KnowledgePage.tsx`（上传文档 + 搜索测试）、`api/client.ts`（调已有 `/api/rag/*`）、路由 + 侧边栏入口；后端仅补 `@PreAuthorize("hasAuthority('ai_assistant')")`
- **要点**：后端已完整可用，**本任务不改 RAG 后端**。
- **验收**：上传 txt/md → 搜索返回 chunk。
- **预估**：30~50 万

### 阶段 3：生产加固

#### T3.1 可观测性接通
- **改动**：删除 `observability/ChatMetrics.java` 的 TODO 骨架改为真实埋点并在 `ChatService`/`RagServiceImpl`/`StreamTaskServiceImpl` 调用；`pom.xml` + actuator/micrometer-prometheus；`application.yml` 暴露 `/actuator/health,metrics`
- **验收**：`/actuator/metrics` 可见 `llm.stream.duration`。
- **预估**：30~50 万

#### T3.2 登录锁定 + 审计日志
- **改动**：`AuthService.java`（失败计数存 Redis，5 次锁 10 分钟）、V12（`sys_audit_log`）、登录/导入/改密处写日志、`AdminController` 查日志接口 + 简单前端表格
- **验收**：单测：连续 5 次错密码 → 第 6 次返回 429。
- **预估**：40~60 万

#### T3.3 移动端适配 + 收尾
- **改动**：`dashboard.css`/布局断点、README 全面改写（与真实功能对齐）、截图更新、`.env.example` 补充
- **验收**：375px 宽度三页可用；README 无一句不实。
- **预估**：30~50 万

---

## 3. 会话协议（每个任务必须遵守）

1. **开场白固定**：`读 docs/PRODUCT_PLAN.md 的任务 T X.X，只读该章节和第 1 章相关小节。不要通读仓库，用 Glob/Grep 按需定位。`
2. **设计疑问一律回第 1 章**：文档没写的决策 → 停下来问用户，不得自行发散方案。
3. **完成标准**：代码 + 测试同 commit → 本地跑 `./mvnw test` 和 `npm run test -- --run` → 全绿 → 更新本文档进度看板 `[x]` → 提交 commit（含 `Co-Authored-By: Claude Code <noreply@anthropic.com>`）。
4. **失败处理**：同一任务返工超过 3 轮 → 停止，向用户汇报卡点（避免无限烧 token）。
5. **禁止**：顺手重构无关代码、通读整个目录、在会话中探索"以后可能用到"的东西。

## 4. Token 节省规则

| # | 规则 | 原理 |
|---|---|---|
| 1 | 一任务一会话，完成即开新 | 长会话累积上下文是最大黑洞（每轮都重复计费） |
| 2 | 本文件是唯一交接载体，禁止靠对话记忆续命 | 会话间传递 = 几百 tokens vs 重探索 = 几万 |
| 3 | 先设计后编码（第 1 章已冻结） | 返工一次比设计文档贵一个量级 |
| 4 | 用 Glob/Grep 定点读，禁止整目录通读 | 输出按需加载 |
| 5 | 测试先行于演示：让测试暴露问题，别让 AI 看浏览器截图猜 bug | 截图/手工描述调试是 token 灾难 |
| 6 | 每次 commit，git diff 是最好的状态记录 | `git diff HEAD~1` 比口头描述精确 |
| 7 | 🔺 标记的连续任务同会话执行 | 避免重复读同批文件 |
| 8 | 模型选档：T0.1/T0.3/T1.4/T2.2 等机械任务用低档模型，T1.1 用高档 | 分档直接降单价 |
| 9 | 进度看板只勾不改；需求变更写进第 1 章再执行 | 防止计划漂移导致全量重读 |
| 10 | 你（用户）本地跑测试，把**失败输出**贴给 AI 而非让 AI 自己复现环境 | 环境问题消耗最大且不可复用 |

## 5. 进度看板

- [x] T0.1 数据库与模型租户化
- [x] T0.2 注册建商户 + 租户上下文
- [ ] T0.3 Analytics 查询全部接入租户过滤
- [ ] T0.4 Excel 导入（后端）
- [ ] T0.5 导入前端页
- [ ] T1.1 Tool Calling（删空壳）
- [ ] T1.2 改密 + 个人设置页
- [ ] T1.3 管理接口 + 真实 @PreAuthorize
- [ ] T1.4 管理后台前端 + 看板导出
- [ ] T2.1 预警规则 + 站内通知
- [ ] T2.2 RAG 知识库前端
- [ ] T3.1 可观测性接通
- [ ] T3.2 登录锁定 + 审计日志
- [ ] T3.3 移动端适配 + 收尾

**总预估：800 万 ~ 1300 万 tokens**（按本协议执行的区间；无协议随意开发通常 2~3 倍）。
