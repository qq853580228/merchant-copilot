# Merchant Copilot 真产品实施计划（Token 可控版 v2）

> 本文档是**索引 + 冻结决策 + 任务卡总集**。
> 执行时每个会话只读 `docs/tasks/<任务号>.md`（由本文 §2 对应卡片复制而来），不要通读本文。
> 一次只做一张卡，做完勾看板、提交、开新会话。

---

## 0. 事故复盘：T1.1 为什么烧掉 8000 万 token / 10 小时

| # | 根因 | 表现 | 本版对策 |
|---|---|---|---|
| 1 | 任务颗粒度过大：删包 + 后端流式循环 + 事件契约 + 前端消费 + 集成测试塞进一个任务 | 任一处不通就要在整个仓库找原因，搜索面 = 全仓 | 拆成 T1.1a/b/c/d 四个可单独验收的卡（§2） |
| 2 | 验收依赖真实大模型 | 「回答含真实聚合数」需要 API Key、网络、模型稳定输出；无 Key 时反复造 mock、改配置、验证失败再改，形成死循环 | 验收全部离线：`ScriptedChatModel` 脚本化假模型；真实模型验收标记为**人工验收**，不计入 AI 任务 |
| 3 | 「改完必跑全量测试」 | `./mvnw test` 数十秒~数分钟、Spring 上下文日志上千行，日志本身进上下文，每轮数万 token | 只跑 `-Dtest=目标测试` + `tail -30`；全量测试只在阶段收官由**用户**跑 |
| 4 | 文件描述到类级不到方法级 | 「ChatService.java（流式 tool_calls 分支）」没有方法名/锚点 → 必然整文件读、读相邻类推断架构 | 卡片写「改动范围」+ 符号级锚点；不确定的标注「勘查步确认」，勘查预算 3 次 Grep |
| 5 | 「3 轮上限」无计量 | 模型自我判定「这次不算一轮」，实际跑了几十轮 | 改为可计数指标：工具调用次数、构建次数、墙钟时间（CLAUDE.md §1） |
| 6 | 契约没落纸 | SSE 事件结构、工具签名、DTO 字段现场发明，前后端对不上反复改 | §1.4 冻结逐字契约，卡片直接引用 |
| 7 | 命令无管控 | `spring-boot:run` / `npm run dev` / `docker compose` 起进程后挂住等端口，时间全耗在等待 | 命令白名单 + 黑名单 + 120s 超时 + 禁止重跑（CLAUDE.md §3） |
| 8 | 无停止机制 | 没有「到点必须停」的触发条件，模型会一直「优化」 | 预算铁律 + 止损卡 |

**换算**：原 T1.1 预算写 70~120 万，实际 8000 万（≈ 100 倍偏差）。偏差来源不是模型笨，是**验收不可离线判定**。新版所有卡片的验收命令都必须满足：不联网、不需要真模型、不需要人工看浏览器、输出 ≤30 行。

---

## 1. 全局设计冻结（不得重新讨论，实现时不得更改）

### 1.1 多租户模型
- `sys_user` 增加 `merchant_id BIGINT NULL`；`NULL` = 平台管理员（可看全部，仅 admin 使用）。
- 新表 `sys_merchant(id, name, status, created_at)`。
- 所有 `biz_*` 业务表（`biz_sales_daily`、`biz_store`、`biz_product` 等）增加 `merchant_id BIGINT NOT NULL`。
- 注册流程：`POST /api/auth/register` → 事务内创建 `sys_merchant` + `sys_user(merchant_id=新id)` + 默认角色 `operator` 权限。
- 租户上下文：`JwtAuthFilter` 解析 token 后将 `merchantId` 写入 `SecurityContext` principal attribute；`MerchantContext.current()` 静态读取（仿 `UserContext` 模式）。
- 所有 analytics SQL 第一个过滤条件即 `merchant_id = #{merchantId}`；`MerchantContext` 为 null（平台管理员显式传 `merchantId=null`）时不过滤——仅 `/api/analytics` 且 admin 可走此分支。

### 1.2 Excel 导入格式
- 表头固定（第 1 行）：`日期,门店名称,商品名称,数量,销售额,成本`；日期 `yyyy-MM-dd`；金额单位元。
- 后端 Apache POI 读 `.xlsx`；逐行校验，**合法行入库、错误行跳过**；响应 `{inserted, errors:[{row, reason}]}`；按批 `biz_import_batch(id, merchant_id, filename, inserted, error_count, errors_json, created_by, created_at)` 记录，整批一个事务。
- 门店/商品按名称匹配，不存在则在该 merchant_id 下新建。
- 接口：`GET /api/merchant/import/template`、`POST /api/merchant/import`（multipart）、`GET /api/merchant/imports`（分页）。
- 权限码复用 `biz_sales`；新增 `MerchantImportController`，类级 `@PreAuthorize("hasAuthority('biz_sales')")`。

### 1.3 Demo 模式
- `SEED_DEMO_ENABLED=true`（local/dev 默认 true，prod false）时播种 `sys_merchant(id=1, name='演示商户')` + `merchant_id=1` 的演示数据 + admin 用户 `merchant_id=1`。
- 演示路径与真实路径完全一致，**不写 if 分支绕过租户过滤**。

### 1.4 Tool Calling（冻结，逐字实现）

**工具类**：`ai/tools/AnalyticsTools.java`（包 `com.merchantcopilot.ai.tools`，已勘查确认，后续沿用）。

四个方法，注解以项目内 Spring AI 版本为准（`@Tool` + `@ToolParam`；若版本用 `@Tool(name=..., description=...)` 写法则从之）：

```java
@Tool(name = "get_sales_summary",
      description = "查询指定日期区间的销售汇总：销售额、订单数、客单价、成本、毛利")
String getSalesSummary(@ToolParam(description = "开始日期 yyyy-MM-dd") String dateFrom,
                       @ToolParam(description = "结束日期 yyyy-MM-dd") String dateTo);

@Tool(name = "get_sales_trend",   description = "查询指定日期区间的按日销售趋势")
String getSalesTrend(@ToolParam(description = "开始日期 yyyy-MM-dd") String dateFrom,
                     @ToolParam(description = "结束日期 yyyy-MM-dd") String dateTo);

@Tool(name = "get_store_ranking", description = "查询指定日期区间内各门店销售额排名")
String getStoreRanking(...同上两参数...);

@Tool(name = "get_product_ranking", description = "查询指定日期区间内各商品销售额排名")
String getProductRanking(...同上两参数...);
```

- 返回值统一 `String`（JSON 或已格式化文本，实现时二选一并固定，返工不允许换）。
- 工具内部一律 `MerchantContext.current()` 取租户，**方法签名不允许出现 merchantId**。
- 单次请求最多 **3 次**工具往返，超限直接以已有信息收尾出文本。

**SSE 事件（冻结，前端按此解析）**：

```
event: tool_call
data: {"type":"tool_call","name":"get_sales_summary","status":"start","error":null}

event: tool_call
data: {"type":"tool_call","name":"get_sales_summary","status":"done","error":null}
```

- `status` 只有 `start` / `done` 两个值；`error` 为 null 或简短错误串。
- 前端只做静默/折叠展示，**解析失败不得影响文本流渲染**。
- 原有 `message` / `done` 等事件类型与顺序不变。

### 1.5 其余 API 契约（冻结）
- `PUT /api/auth/password` `{oldPassword, newPassword}`（登录态，校验旧密码）。
- `GET/PUT /api/auth/profile` `{displayName}`。
- `GET /api/admin/users?page&size`、`PUT /api/admin/users/{id}/roles` `{roleCodes}`、`PUT /api/admin/users/{id}/status` `{enabled}` — 类级 `@PreAuthorize("hasAuthority('sys_user')")`。
- `GET /api/admin/roles` — `@PreAuthorize("hasAuthority('sys_role')")`。
- 预警：`biz_alert_rule(id, merchant_id, metric[summary|trend], threshold, direction[lt|gt], enabled, created_at)`；`biz_notification(id, merchant_id, title, body, read, created_at)`。检查时机：导入完成 & 登录后懒检查（同步方法，不做调度器）。接口：`/api/merchant/alerts` CRUD + `GET /api/merchant/notifications` + `POST /api/merchant/notifications/read-all`。
- 导出：纯前端（CSV 由已聚合的 react-query 数据转换；PNG 用 ECharts `getDataURL`），**不加后端接口**。

### 1.6 技术约束
- 导入用 POI（`org.apache.poi:poi-ooxml`）；导出不加新依赖；预警不加调度框架（含 `@Scheduled`）。
- 新增/修改的测试与代码同 commit。
- 迁移文件序号已占用至 `V10`；新迁移从 `V11` 起。

### 1.7 测试策略（新增冻结，最关键一条）
- **所有 LLM 相关测试必须离线**：使用 test 源集里的 `ScriptedChatModel`（实现 `ChatModel`，持有一个脚本队列，第 n 次调用返回预置 `content` 和可选 `toolCalls`）。
- 测试禁止：连真实模型、真实外网、真实 Redis/MySQL（用 H2 + mock/stub）。
- 需要真实模型/真实交互才能确认的点 → 写进卡片的「人工验收」一节，由用户手动做，**不算 AI 任务完成条件**。

### 1.8 命名约定（减少现场发明）
- 后端测试：`src/test/java/<同包>/XxxTest.java`，与被测类同包。
- 前端测试：`src/<模块>/__tests__/xxx.test.ts`。
- 新增页面：`src/pages/<Name>Page.tsx`；新增 API 方法统一进 `src/api/client.ts`。
- 路由常量统一进 `src/constants/route.ts`。

### 1.9 统一响应信封与业务错误码（冻结，2026-12-18）
- **形状**：所有 JSON 响应统一 `{code: number, data: any, message: string}`。成功 `{code: 200, data: <裸DTO|null>, message: "OK"}`；失败 `{code: 非200, data: null, message: <可读文案>}`。HTTP status 独立保留语义（400/401/403/500），`code` 供前端分支。
- **code 分段**：`200` 成功；`10xxx` 参数/校验（`10001 PARAM_INVALID`）；`20xxx` 认证/鉴权（现有 AuthException 码逐一映射：`20001 INVALID_CREDENTIALS`、`20002 ACCOUNT_LOCKED`、`20003 USER_DISABLED`、`20004 CAPTCHA_EXPIRED`、`20005 REFRESH_TOKEN_EXPIRED`…）；`40xxx` 业务（首批 `40001`，后续卡追加，追加即更新本节）；`50001` 未知系统异常。
- **实现**：成功信封走 `ResponseBodyAdvice` 统一包装，错误信封走 `ApiExceptionHandler`，不逐个改 controller 方法体；SSE 事件 `data` 同样包信封（error 事件为 `{code:非0, data:null, message}`，tool_call 的 data 仍为 §1.4 载荷）。**排除项**：无响应体端点（204 等）不包装。
- **前端**：`unwrap` 的 `{code, data}` 分支为唯一通道，按 `code` 分支处理，`message` 兜底。
- 原 §2 待办「不做全量响应包装」约束由此节决策推翻。

---

## 2. 任务卡

### 卡片格式（所有卡必须含这 7 段，缺一段即视为计划不合格）

```
范围：要改哪些文件（含符号级锚点，如 类#方法）
契约：引用 §1.x，或就地写清签名/字段/事件结构
做法：≤5 条要点，不写原理
验收：可离线执行的单条命令 + 期望结果
人工验收：需要人看的点（可写「无」）
预算：token 上限 / 工具调用上限 / 墙钟上限
不碰：本卡禁止改动的文件/模块
```

- 标 🔗 的相邻卡片共用同一批文件，**可同会话连续执行**；其余一律新会话。
- 预算含义：**超预算未完成 → 输出止损卡并停**，不允许"再冲一下"。

---

### 阶段 0：地基（已完成，归档）

- **[x] T0.1 数据库与模型租户化** — V9 迁移、`sys_merchant`、`sys_user.merchant_id`、`biz_*` 加列回填、`AdminDataSeeder` 播种。
- **[x] T0.2 注册建商户 + 租户上下文** — `AuthService`、`JwtAuthFilter`、新增 `MerchantContext`。
- **[x] T0.3 Analytics 全部接入租户过滤** — 5 条 SQL 首条件 `merchant_id`；双商户互不可见集成测试。
- **[x] T0.4 Excel 导入后端** — `MerchantImportController` / `ImportService` / `ImportMapper` / `biz_import_batch`。
- **[x] T0.5 导入前端页** — `DataImportPage`、模板下载、回执、历史表格。

> 阶段 0 若需回看实现细节，只读相关文件，不读本档历史。

---

### 阶段 1：产品闭环

#### T1.1a 工具层独立可测（无流式、无前端）🔗

- **范围**：新增 `ai/tools/AnalyticsTools.java`；仅调用 `AnalyticsService` 既有方法，不改其签名；新增 `src/test/java/.../AnalyticsToolsTest.java`。
- **契约**：§1.4 四个工具方法（注解名、参数名、description 逐字照抄）；租户一律 `MerchantContext.current()`。
- **做法**：
  1. 实际签名（已勘查）：`getSummary(LocalDate from, LocalDate to, Long merchantId)`、`getTrend(同前)`、`getStores(from, to, int limit, merchantId)`、`getProducts(from, to, int limit, merchantId)`；返回 `SalesSummary` / `List<TrendPoint>` / `List<StoreRankingItem>` / `List<ProductRankingItem>`。
  2. 四个 `@Tool` 方法只做「取租户 → 调 service → 结果转 String」，不写业务逻辑、不做格式化框架。
  3. 测试用 mock 的 `AnalyticsService` + 静态设置 `MerchantContext`，断言「传了正确 merchantId、日期原样透传、返回非空」。
- **验收**：`./mvnw -q -o test -Dtest=AnalyticsToolsTest -DfailIfNoTests=false 2>&1 | tail -30` → BUILD SUCCESS，测试全绿。
- **人工验收**：无。
- **预算**：≤15 万 token / ≤20 次工具调用 / ≤60 分钟。
- **不碰**：`ChatService`、`ChatEventPayloads`、`OpenAiChatModelClient`、任何前端文件、`AnalyticsService` 的签名。

#### T1.1b 流式 tool_calls 循环（后端，离线可测）🔗

- **范围**：`ChatService.java`（流式方法内新增 tool 循环分支）、`OpenAiChatModelClient.java`（暴露 `toolCalls`，若已有字段则不引入新抽象）、`DemoChatModelClient.java`（固定文案、不走工具）；新增 test 源集 `ScriptedChatModel`、`ChatServiceToolCallTest`。
- **契约**：
  - 循环语义（伪码，按此实现，参数名可随现状）：
    ```
    rounds = 0
    while 模型返回 toolCalls 且 rounds < 3:
        逐个执行 toolCall → 收集结果
        以 role=tool 追加消息
        再次请求模型（流式）
        rounds++
    继续流出文本直到结束
    ```
  - 工具执行异常 → 该轮结果填 `error` 文本，继续循环，不抛给用户。
  - `DemoChatModelClient` 直接返回固定答案，**不产生 toolCalls**。
- **做法**：只改流式方法内部；工具注册从 `AnalyticsTools` 取 bean，不新建 registry。
- **验收**：`./mvnw -q -o test -Dtest=ChatServiceToolCallTest -DfailIfNoTests=false 2>&1 | tail -30` → 通过。测试用 `ScriptedChatModel`：第 1 轮返回 `get_sales_summary` 调用，第 2 轮返回纯文本；断言「工具被执行 1 次、最终文本为第 2 轮内容、tool 消息被追加」。
- **人工验收**：无（真实模型联调放到 T1.1d 之后由用户手工做）。
- **预算**：≤25 万 token / ≤30 次工具调用 / ≤90 分钟。
- **不碰**：前端、`ChatEventPayloads` 的事件结构、`AnalyticsService`、SSE 控制器。

#### T1.1c SSE 事件 + 前端静默 🔗

- **范围**：`ChatEventPayloads.java`（新增 tool_call 载荷）+ 新增 `ChatEventPayloadsTest`、流式输出处发事件、`src/pages/chat/useChatStream.ts`（解析 tool_call，仅收集/折叠，不渲染进气泡）、新增 `src/pages/chat/__tests__/useChatStream.test.ts`。
- **契约**：§1.4 事件 JSON 逐字。前端：遇到 `tool_call` 只更新本地 `toolCalls` 状态或忽略；解析失败 catch 后 continue，不影响文本。
- **做法**：ChatEventPayloads 新增 tool_call 载荷方法；流式输出处按 §1.4 发事件；useChatStream 只更新本地 toolCalls 状态，解析失败 catch 后 continue。
- **验收**：
  - 后端：`./mvnw -q -o test -Dtest=ChatEventPayloadsTest -DfailIfNoTests=false 2>&1 | tail -30`
  - 前端：`npx vitest run src/pages/chat/__tests__/useChatStream.test.ts 2>&1 | tail -30`
- **人工验收**：无。
- **预算**：≤15 万 token / ≤25 次工具调用 / ≤60 分钟。
- **不碰**：`ChatService` 循环逻辑、消息气泡渲染组件、`AnalyticsTools`。

#### T1.1d 删空壳 + 收尾 🔗

- **范围**：删除 `tool/` 整个包；Grep 残留引用并清理 import；`docs/PRODUCT_PLAN.md` §5 勾选；README 若有工具说明则同步一句。
- **契约**：无（纯删除，不涉及接口）。
- **做法**：先 Grep 全仓 `tool\.` 与包名引用，确认无引用后再删；删除后只跑一次编译。
- **验收**：`./mvnw -q -o compile 2>&1 | tail -20` → BUILD SUCCESS。
- **人工验收**（用户执行，不占 AI 预算）：起本地 dev，真实模型问"上个月销售额"，看到工具被调用、答案含真实数字；前端无报错。
- **预算**：≤5 万 token / ≤10 次工具调用 / ≤30 分钟。
- **不碰**：其它一切。

---

#### T1.2 改密 + 个人设置页

- **范围**：`AuthController`、`AuthService`、新增 `pages/SettingsPage.tsx`、`router/index.tsx`（启用已有 `ROUTE_PATH.settings`）、`api/client.ts`；新增 `AuthPasswordTest`。
- **契约**：§1.5 改密与 profile 两组接口。
- **做法**：设置页 = 改密表单 + 显示名表单，antd Form；不做头像、不做主题、不做退出登录改造。
- **验收**：`./mvnw -q -o test -Dtest=AuthPasswordTest -DfailIfNoTests=false 2>&1 | tail -30` → 旧密码错误被拒、正确则更新。
- **人工验收**：页面能打开、表单能提交。
- **预算**：≤20 万 / ≤25 次 / ≤60 分钟。
- **不碰**：注册流程、JWT 结构、admin 接口。

#### T1.3 管理接口 + 真实 @PreAuthorize

- **范围**：新增 `AdminUserController`、`AdminUserService`、`SysRoleMapper`（如缺）、`SysUserMapper`（分页/改角色/改状态）；`AnalyticsController` 外补 `@PreAuthorize`（Conversation / Share / FileUpload 按 §1.5 意图补对应权限码）；新增 `AdminUserControllerTest`。
- **契约**：§1.5 admin 四个接口 + 权限码。
- **做法**：角色只 `admin` / `operator` 两枚，不做勾选 UI；分页默认 1/20。
- **验收**：`./mvnw -q -o test -Dtest=AdminUserControllerTest -DfailIfNoTests=false 2>&1 | tail -30` → operator 调 admin 接口 403、admin 200。
- **人工验收**：无。
- **预算**：≤30 万 / ≤30 次 / ≤90 分钟。
- **不碰**：前端、权限表结构变更。

#### T1.4 管理后台前端 + 看板导出

- **范围**：新增 `pages/admin/UsersPage.tsx`、`router/index.tsx`（路由守卫按 `sys_user`）、`pages/analytics/AnalyticsPage.tsx`（导出按钮）、新增 `utils/exportCsv.ts`、`utils/__tests__/exportCsv.test.ts`。
- **契约**：§1.5；导出为纯前端，不加后端接口。
- **做法**：用户表 + 角色 Select + 启用开关；CSV 导出趋势+排行，PNG 用 `chartRef.getDataURL()`。
- **验收**：`npx tsc --noEmit 2>&1 | tail -20` → 无错误；`npx vitest run src/utils/__tests__/exportCsv.test.ts 2>&1 | tail -30`。
- **人工验收**：点导出能下载文件。
- **预算**：≤25 万 / ≤25 次 / ≤60 分钟。
- **不碰**：后端、`<Can>` 组件语义。

---

### 阶段 2：管理与运营

#### T2.1 预警规则 + 站内通知

- **范围**：V11 迁移（§1.5 两表）、新增 `AlertController`、`NotificationController`、`AlertService`（导入后 + 登录后懒检查）、`AuthService`（登录触发一处）、新增 `pages/AlertPage.tsx` + 顶栏通知铃铛、`api/client.ts`；新增 `AlertServiceTest`。
- **契约**：§1.5。指标先只做 `summary`，字段 `metric` 保留。
- **验收**：`./mvnw -q -o test -Dtest=AlertServiceTest -DfailIfNoTests=false 2>&1 | tail -30` → 低于阈值生成通知、已读持久化。
- **人工验收**：无。
- **预算**：≤30 万 / ≤30 次 / ≤90 分钟。
- **不碰**：调度器、邮件/短信、AnalyticsService 签名。

#### T2.2 RAG 知识库前端

- **范围**：新增 `pages/KnowledgePage.tsx`（上传 + 搜索）、`pages/__tests__/KnowledgePage.test.tsx`、`api/client.ts`、路由 + 侧边栏入口；后端仅补 `@PreAuthorize("hasAuthority('ai_assistant')")`。
- **契约**：调已有 `/api/rag/*`，**不改 RAG 后端**。
- **做法**：页面内调已有 `/api/rag/*` 完成上传与搜索；路由和侧边栏各加入口。
- **验收**：`npx tsc --noEmit 2>&1 | tail -20` 通过；`npx vitest run src/pages/__tests__/KnowledgePage.test.tsx 2>&1 | tail -30`。
- **人工验收**：无。
- **预算**：≤15 万 / ≤20 次 / ≤45 分钟。
- **不碰**：RAG 服务实现、向量库配置。

#### T2.3 RAG 文档管理 🔗

- **范围**：`RagController` 新增 `GET /api/rag/documents`、`DELETE /api/rag/documents/{id}`（MySQL 软删 + Qdrant 按 document_id 删点），`RagService`/Mapper/`VectorStoreClient` 配套；`KnowledgePage` 加文档列表与删除，`api/client.ts` 补两函数；新增 `RagServiceTest`。
- **契约**：见 `docs/tasks/T2.3.md` 内联定义（§1.5 新增两条）。
- **验收**：`RagServiceTest` + `tsc --noEmit` + `KnowledgePage.test.tsx` 通过；人工上传后列表可见、删除后搜索不再命中。
- **人工验收**：页面上传/删除闭环。
- **预算**：≤25 万 / ≤30 次 / ≤90 分钟。
- **不碰**：上传与搜索链路、`TextSplitter`、向量库配置、`ApiExceptionHandler`。

#### T2.4 知识库文档预览 🔗

- **范围**：后端 `GET /api/rag/documents/{id}/content`（切片重建正文 + 重叠去重，404 走 ResponseEntity 不进兜底）；前端新增 `/knowledge/doc/:id` 预览页 + 列表标题新开页签，`api/client.ts` 补一函数；`RagServiceTest` 补用例、新增 `KnowledgeDocPreviewPage.test.tsx`。
- **契约**：见 `docs/tasks/T2.4.md` 内联定义（§1.5 再增一条）。
- **验收**：`RagServiceTest` + `tsc --noEmit` + 两个前端测试文件通过；人工点文件名新页签预览、内容与上传一致。
- **人工验收**：新页签预览闭环。
- **预算**：≤20 万 / ≤25 次 / ≤75 分钟。
- **不碰**：上传/搜索/删除链路、`TextSplitter`、向量库配置、`ApiExceptionHandler`、登录鉴权。

---

### 阶段 3：生产加固

#### T3.1 可观测性接通

- **范围**：`observability/ChatMetrics.java`（去掉 TODO 骨架，真实埋点）、`ChatService` / `RagServiceImpl` / `StreamTaskServiceImpl` 各一处调用；`pom.xml` + actuator/micrometer-prometheus；`application.yml` 暴露 `/actuator/health,metrics`；新增 `ChatMetricsTest`。
- **契约**：无新增对外契约（仅内部埋点）。
- **做法**：ChatMetrics 四处 TODO 换成真实 Timer/Counter；三个服务各埋一处；pom 与 application.yml 接入 actuator。
- **验收**：`./mvnw -q -o test -Dtest=ChatMetricsTest -DfailIfNoTests=false 2>&1 | tail -30`（断言计时器被记录一次）。
- **人工验收**：启动后 `/actuator/metrics` 可见 `llm.stream.duration`。
- **预算**：≤15 万 / ≤20 次 / ≤45 分钟。
- **不碰**：日志框架、链路追踪。

#### T3.2 登录锁定 + 审计日志

- **范围**：`AuthService`（失败计数存 Redis，5 次锁 10 分钟）、V14（`sys_audit_log`）、登录/导入/改密处写日志、admin 查日志接口 + 简单前端表格；新增 `LoginLockTest`。
- **契约**：无新增对外契约（锁定规则：连错 5 次锁 10 分钟）。
- **做法**：AuthService 失败计数入 Redis；V14 建 sys_audit_log；登录/导入/改密写日志并加 admin 查询接口与表格。
- **验收**：`./mvnw -q -o test -Dtest=LoginLockTest -DfailIfNoTests=false 2>&1 | tail -30` → 连错 5 次，第 6 次 429。
- **人工验收**：无。
- **预算**：≤20 万 / ≤25 次 / ≤60 分钟。
- **不碰**：JWT 结构、密码加密方式。

#### T3.3 移动端适配 + 收尾

- **范围**：`dashboard.css` / 布局断点、README 全面改写（与真实功能对齐）、截图更新、`.env.example` 补充。
- **契约**：无。
- **做法**：改断点与布局；按真实功能改写 README；更新截图；补 `.env.example`。
- **验收**：`npx tsc --noEmit 2>&1 | tail -20`；`npx vitest run 2>&1 | tail -30`（此时允许一次前端全量）。
- **人工验收**：375px 宽三页可用；README 无一句不实。
- **预算**：≤15 万 / ≤20 次 / ≤60 分钟。
- **不碰**：功能代码。

### 待办（未排期，只记方向不定契约）

#### 业务错误码体系 —— 已排期（2026-12-18）

- 契约已冻结 → §1.9；任务卡 → `docs/tasks/T4.1.md`（后端信封）、`docs/tasks/T4.2.md`（前端切换）。原「不做全量响应包装」约束已由用户决策推翻，以 §1.9 为准。

---

## 3. 会话协议（每个会话必须遵守）

1. **开场**：只发一句话 —— `读 CLAUDE.md 和 docs/tasks/T?.?.md，按开工卡流程执行。`
2. **开工卡 → 等确认 → 动手**（CLAUDE.md §0）。未确认不动手。
3. **设计疑问回 §1**：文档没写的决策 → 停下来问用户，禁止自行发散方案、禁止"我先按 A 方案实现后面再改"。
4. **完成**：代码 + 测试同 commit → 只跑卡内验收命令 → 全绿 → 勾 §5 看板 → commit（含 `Co-Authored-By: Claude Code <noreply@anthropic.com>`）→ 输出交接卡。
5. **失败**：触发任一预算上限 → 输出止损卡 → 停。不允许在会话内换第三种方案。
6. **禁止**：顺手重构、通读目录、探索"以后可能用到"、改测试来变绿、跑黑名单命令。

---

## 4. Token 与时长控制规则

| # | 规则 | 为什么 |
|---|---|---|
| 1 | 一卡一会话，完成即开新 | 长会话每轮重复计费，是最大黑洞 |
| 2 | 卡片是唯一交接载体，禁止靠对话记忆续命 | 交接卡几百 token vs 重探索几万 token |
| 3 | 验收必须离线可判定（单测 + tail -30） | 真实模型/真实环境验证是 10 小时的直接原因 |
| 4 | 只跑 `-Dtest=目标`，禁止全量测试 | 全量日志进上下文，单次可达数万 token |
| 5 | 命令白名单 + 120s 超时 + 禁止重跑 | 挂住的进程 = 时间黑洞 |
| 6 | 卡片写到方法级锚点，不确定的限定勘查预算 | 未知范围 → 全仓搜索 → 爆炸 |
| 7 | 契约（签名/事件/字段）冻结在文档里 | 现场发明的契约必然返工两次 |
| 8 | 硬指标熔断：40 次工具调用 / 2 次构建 / 90 分钟 | 让"停"成为默认行为，而不是靠模型自觉 |
| 9 | 手工验收与 AI 任务分离 | 人看浏览器 5 分钟 vs AI 猜 bug 两小时 |
| 10 | 需求变更先改 §1 再改卡，进度看板只勾不改 | 防计划漂移导致全量重读 |

**剩余任务预算合计：约 230 万 token / 约 11 小时**（原计划剩余部分标注 560 万，实际按新协议执行预计 200~250 万）。

---

## 5. 进度看板

- [x] T0.1 数据库与模型租户化
- [x] T0.2 注册建商户 + 租户上下文
- [x] T0.3 Analytics 全部接入租户过滤
- [x] T0.4 Excel 导入（后端）
- [x] T0.5 导入前端页
- [x] T1.1a 工具层独立可测
- [x] T1.1b 流式 tool_calls 循环（后端）
- [x] T1.1c SSE 事件 + 前端静默
- [x] T1.1d 删空壳 + 收尾
- [x] T1.2 改密 + 个人设置页
- [x] T1.3 管理接口 + 真实 @PreAuthorize
- [x] T1.4 管理后台前端 + 看板导出
- [x] T2.1 预警规则 + 站内通知
- [x] T2.2 RAG 知识库前端
- [x] T2.3 RAG 文档管理
- [x] T2.4 知识库文档预览
- [x] T2.5 RAG 知识库租户隔离
- [x] T3.1 可观测性接通
- [x] T3.2 登录锁定 + 审计日志
- [x] T3.3 移动端适配 + 收尾
- [x] T3.4 管理列表条件过滤（用户 / 审计 / 导入历史）
- [x] T3.5 管理员重置用户密码
- [x] T5.1 对话内工具调用轨迹渲染
- [x] T4.1 后端统一响应信封 + 数字错误码
- [x] T4.2 前端信封切换 + 按 code 分支
- [x] T5.2 经营分析导出补全（CSV 全量 + PNG 改名）
- [x] T5.3 流式面板提前折叠（参考来源 / 思考过程）

---

## 6. 落地动作（一次性，15 分钟）

1. 用本文替换仓库 `docs/PRODUCT_PLAN.md`，用新版替换根目录 `CLAUDE.md`。
2. 建 `docs/tasks/` 目录，把 §2 的每张卡剪出去，存成 `T1.1a.md`、`T1.1b.md`……（一对一，卡内不要带别的任务的上下文）。
3. 从 `T1.1a.md` 开始：新开会话 → 只发 `读 CLAUDE.md 和 docs/tasks/T1.1a.md，按开工卡流程执行。`
4. T1.1 之前被暂停的半成品，先跑 `git status` 看是否已产生未提交改动；有则 `git stash` 或直接丢弃重做（T1.1a 是从零新增文件，重做成本低于修复混杂状态）。