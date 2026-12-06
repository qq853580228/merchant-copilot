# Merchant Copilot - 求职向企业级加固 PRD

## Overview
- **Summary**: 将 `merchant-copilot`（AI 商家经营 Copilot，React + Spring Boot 全栈）从「功能可跑的 demo」加固为「可写进简历、可演示、可面试」的企业级项目：补齐版本控制与 GitHub 展示、后端真实鉴权（含注册/验证码/权限）、经营分析看板、前端质量测试与视觉设计升级。
- **Purpose**: 作为求职作品集项目，覆盖 AI 前端与 AI 全栈两个方向的核心考察点（鉴权、并发、可视化、工程化、测试）。
- **Target Users**: 招聘方 / 面试官 / 项目维护者（开发者本人）。

## Goals
- 项目可 `git clone` 后按 README 一键启动，前端 + 后端 + MySQL + Redis 全栈可跑。
- 后端具备企业级鉴权：注册、登录（账号密码 + 图形验证码）、JWT 无感刷新、方法级权限，与前端已有 axios 401 刷新链路真实联调。
- 新增经营分析看板（数据可视化 + AI 联动），成为前端/全栈的亮点页。
- 核心亮点（axios 并发/重试/竞态/刷新）有单测背书；组件层有测试；后端鉴权与看板有测试；CI 全绿。
- 根目录有完整 README（架构图、技术栈、启动、截图、默认账号、徽章），仓库推送到 `https://github.com/qq853580228/merchant-copilot`。
- 看板页按 frontend-design 方法论做一次视觉升级，摆脱模板化观感。

## Non-Goals
- 不接真实短信/邮件通道（prod 仅预留接口与配置，不实现第三方 SDK 调用）。
- 不做多租户/复杂 RBAC 工作流，仅做用户-角色-权限的基础模型与方法级校验。
- 不做移动端 App / 小程序。
- 不提交任何真实 API Key（AI、短信、邮件），仅用环境变量与占位。
- 不重构已通过验证的 SSE 流式对话核心链路（仅在其外围做鉴权接入与取消优化）。

## Background & Context
- 前端：React 18 + TS + Vite 5 + Ant Design 5 + React Query + Zustand + react-router v6（Node 18 限制不能上 v7）+ axios。已实现：聊天会话、SSE 流式、停止/重试/重新生成、Markdown 渲染；[api/http.ts](file:///d:/D/personal/react/merchant-copilot/frontend/src/api/http.ts) 已封装并发控制/失败重试/竞态取消/401 无感刷新/业务码解包；路由守卫、ErrorBoundary、vendor 分包已就位。
- 后端：Spring Boot 4.2.0 + MyBatis + Flyway + Redis 限流 + Spring AI 2.1.0 + SSE 流式。**当前零鉴权**：无 Spring Security，[ConversationController](file:///d:/D/personal/react/merchant-copilot/backend/src/main/java/com/merchantcopilot/controller/ConversationController.java) 接口裸奔，`demo-owner` 写死。
- 数据库：[backend/sql/init.sql](file:///d:/D/personal/react/merchant-copilot/backend/sql/init.sql) 已建 18 张表，含 `sys_user/sys_role/sys_permission/sys_refresh_token`（鉴权表已就绪，无 Java 实现）、`biz_store/biz_product/biz_sales_daily/biz_order/biz_order_item`（看板数据源已就绪）。本地 MySQL root/root 默认端口。
- 基础设施：有 [compose.yml](file:///d:/D/personal/react/merchant-copilot/compose.yml)（仅 mysql+redis）、[.github/workflows/ci.yml](file:///d:/D/personal/react/merchant-copilot/.github/workflows/ci.yml)（前后端各自 lint/test/build）。**项目当前不是 git 仓库**（`git rev-parse` 失败）。
- 路由已是 `createBrowserRouter`（browserRouter 模式），符合要求。
- 前端 env 目前只有 `.env.example`，未区分 dev/prod。
- 根目录无 README、无 Dockerfile。
- skill 现状：`code-review`（TRAE-code-review + code-review-report-plugin）可用；`frontend-design` 当前会话未安装（仅 lark-apps 内有一份参考文档），计划先尝试用 trae-capabilities 发现/安装，无法安装则按其方法论手动实现。

## Functional Requirements

- **FR-1 版本控制与展示**: 项目初始化为 git 仓库，添加合理 `.gitignore`，首个提交作为基线，远端指向 `qq853580228/merchant-copilot`。
- **FR-2 README**: 根目录 `README.md`，含 mermaid 架构图、技术栈、本地启动（前端/后端/全栈 docker）、默认账号、徽章占位、截图占位。
- **FR-3 环境配置**: 前端新增 `.env.development` / `.env.production`，并在 `vite-env.d.ts` 声明所有 `VITE_` 变量；后端新增 `application-dev.yml` / `application-prod.yml`，dev 固定验证码 `666666`、内置 `admin/666666`。
- **FR-4 容器化**: 前端（nginx 多阶段）与后端（jre）各一个 Dockerfile；根目录全栈 `docker-compose.yml` 编排 mysql+redis+backend+frontend，健康检查就绪。
- **FR-5 后端鉴权基础**: 引入 Spring Security + JWT；放行 `/api/auth/**` 与 `/api/auth/captcha`，其余接口需携带有效 access token，否则 401。
- **FR-6 注册**: `POST /api/auth/register`（用户名+密码+验证码），密码 BCrypt 哈希入库，默认赋予基础角色。
- **FR-7 登录**: `POST /api/auth/login`（用户名+密码+图形验证码），校验成功返回 `{accessToken, refreshToken, user}`；验证码一次性。
- **FR-8 刷新**: `POST /api/auth/refresh` 校验 refresh token（读 `sys_refresh_token`），轮转返回新 token 对；失效返回 401。
- **FR-9 用户信息/登出**: `GET /api/auth/me` 返回当前用户与权限；`POST /api/auth/logout` 失效 refresh token。
- **FR-10 图形验证码**: `GET /api/auth/captcha` 返回 `{captchaId, image(base64)}`，答案存 Redis（5 分钟过期），校验后删除。
- **FR-11 验证码通道**: dev 环境手机/邮箱验证码固定 `666666`（配置 `app.auth.dev-verification-code=666666`），prod 不固定（预留真实通道接口，本轮不实现第三方）。
- **FR-12 方法级权限**: `@PreAuthorize` 校验权限（如 `/api/analytics/**` 需 `analytics:view`），无权限返回 403；权限数据来自 `sys_permission`，前端 `hasPermission` 与之对齐。
- **FR-13 前端登录改造**: LoginPage 增加图形验证码输入与刷新、注册入口；关闭默认演示登录（`VITE_DEMO_AUTH` 仅 dev 可选开）。
- **FR-14 前端注册页**: 新增 RegisterPage 与路由，调 `/api/auth/register` 成功后跳登录。
- **FR-15 前端鉴权联调**: axios 401 刷新与后端 `/api/auth/refresh` 真实打通；刷新失败清登录态跳 `/login`。
- **FR-16 按钮级权限**: 前端 `<Can permission="...">` 组件，基于 `useAuthStore.hasPermission` 控制渲染。
- **FR-17 看板后端接口**: 提供 `/api/analytics/sales-summary`、`/api/analytics/sales-trend`、`/api/analytics/store-ranking`、`/api/analytics/top-products`，基于 `biz_*` 表聚合。
- **FR-18 看板前端页**: 新增 AnalyticsPage 并挂载路由，含 KPI 卡片 + 至少 3 个 ECharts 图表（趋势/区域/门店排行），有加载/空/错误态。
- **FR-19 AI 联动**: 看板提供「用 AI 分析」入口，将当前筛选数据带入聊天页（预填 prompt 或直接发送）。
- **FR-20 路由取消**: 路由切换 / 页面卸载时自动取消未完成的非 SSE 请求。
- **FR-21 前端测试**: http 层单测覆盖并发排队、失败重试+退避、竞态取消、401 合并刷新、unwrap 解包；至少 3 个组件测试。
- **FR-22 后端测试**: 鉴权（登录/刷新/验证码/权限拦截）与看板查询有单元/集成测试。
- **FR-23 全绿验证**: `npm run lint` / `npm run test -- --run` / `npm run build` / `mvn test` 全部通过。
- **FR-24 设计升级**: 看板页（优先）按 frontend-design 方法论做视觉升级，输出设计方案后落地。
- **FR-25 code-review 摸底**: 建立 git 基线后，对当前代码跑一份结构化 code-review 报告，可执行问题纳入任务队列。

## Non-Functional Requirements
- **NFR-1 性能**: 看板聚合接口在 2400 行日销数据下响应 < 2s。
- **NFR-2 安全**: 密码 BCrypt；access token 短期、refresh token 存库可吊销；验证码一次性且 Redis 过期；不向前端暴露密钥。
- **NFR-3 可维护性**: 前后端分层清晰，常量/类型/接口归类，无大段重复与硬编码魔法数。
- **NFR-4 可观测**: 后端 actuator `/actuator/health` 可用；关键错误有日志。
- **NFR-5 兼容性**: 保持 Node 18 可构建、react-router v6 API；不引入要求 Node ≥20 的依赖。

## Constraints
- **Technical**: Node 18.20.3；Java 21；Spring Boot 4.2.0；Spring AI 2.1.0；MySQL 8.x（本地 root/root）；Redis 7.x；react-router v6；Ant Design 5。
- **Business**: 不接真实第三方（短信/邮件/AI key 不入库不提交）；dev 默认验证码 `666666`、测试账号 `admin/666666`。
- **Dependencies**: 看板依赖 `biz_sales_daily` 种子数据（init.sql 已含）；鉴权依赖 `sys_*` 表（init.sql 已含）。
- **环境**: 本机无 Docker，容器化靠 Dockerfile + CI 构建验证；推送 GitHub 依赖本机已配置的 GitHub 凭证。

## Assumptions
- 验证码方案采用「图形验证码（必选）+ 手机验证码通道（dev 固定 666666，prod 预留接口）」。
- 看板图表默认：KPI 卡片（销售额/订单量/客单价/转化率）+ 销售趋势折线 + 区域销售额柱状 + 门店排行 + 商品 Top N。
- frontend-design：先尝试安装该 skill；若不可用则按其方法论（设计方案→token→签名元素→去模板化→落地）手动实现。
- GitHub 推送：假设本机已配置 GitHub 凭证（SSH 或 credential helper）；若失败则请用户授权。

## Acceptance Criteria

### AC-1: 项目纳入版本控制并推送 GitHub
- **Type**: `rule`
- **Given**: 项目根目录
- **When**: 执行 `git status` 与 `git remote -v`
- **Then**: 是 git 仓库、有提交历史、远端含 `qq853580228/merchant-copilot`；`.gitignore` 排除 `target/`、`frontend/dist/`、`node_modules/`、`.env`/`.env.local`、IDE 目录
- **Pass Condition**: 上述命令均返回预期结果
- **Evidence**: `git remote -v` 输出 + `.gitignore` 内容

### AC-2: 根目录 README 完整
- **Type**: `rule`
- **Given**: 仓库根目录
- **When**: 打开 `README.md`
- **Then**: 含 mermaid 架构图、技术栈清单、本地启动步骤（前端/后端/全栈）、默认账号、徽章占位、截图占位
- **Pass Condition**: 各章节均存在且非空
- **Evidence**: README.md 内容

### AC-3: 前端/后端多环境配置
- **Type**: `rule`
- **Given**: 仓库
- **When**: 检查前端 env 与后端 yml
- **Then**: 前端有 `.env.development`、`.env.production` 且 `vite-env.d.ts` 声明所有 `VITE_` 变量；后端有 `application-dev.yml`/`application-prod.yml`，dev 含 `app.auth.dev-verification-code=666666` 与测试账号配置
- **Pass Condition**: 文件存在且配置项齐备
- **Evidence**: 文件存在性 + 关键配置项

### AC-4: 全栈可容器化
- **Type**: `rule`
- **Given**: 仓库根目录
- **When**: 查看 `Dockerfile`（前后端各一）与根 `docker-compose.yml`
- **Then**: 存在且编排 mysql+redis+backend+frontend 四个服务，含健康检查与依赖顺序
- **Pass Condition**: `docker compose config` 解析通过（在有 Docker 的环境验证；本机构建层面保证配置正确）
- **Evidence**: 文件存在性 + compose 配置校验

### AC-5: 未鉴权访问受保护接口返回 401
- **Type**: `rule`
- **Given**: 后端启动、未携带 token
- **When**: 请求 `GET /api/conversations`
- **Then**: 返回 401
- **Pass Condition**: 响应状态 401
- **Evidence**: 后端集成测试或 curl 输出

### AC-6: 认证接口实现并返回 token 对
- **Type**: `rule`
- **Given**: 后端启动
- **When**: 依次调用 register → login → refresh → me → logout
- **Then**: register 返回 200/201；login 校验图形验证码后返回 `{accessToken,refreshToken,user}`；refresh 返回新 token 对；me 返回用户信息；logout 后 refresh 失效
- **Pass Condition**: 各接口行为符合
- **Evidence**: 后端集成测试用例通过

### AC-7: 图形验证码生成与一次性校验
- **Type**: `rule`
- **Given**: 后端启动
- **When**: GET `/api/auth/captcha` 后用其答案登录，再用同一答案第二次登录
- **Then**: 第一次成功；第二次返回验证码错误；验证码 5 分钟后过期
- **Pass Condition**: 一次性 + 过期
- **Evidence**: 后端测试

### AC-8: dev 固定验证码与测试账号
- **Type**: `rule`
- **Given**: dev 配置
- **When**: dev 环境请求验证码通道
- **Then**: 固定返回 `666666`；`admin/666666` 可登录；prod 配置不固定
- **Pass Condition**: 行为符合
- **Evidence**: 配置项 + 测试

### AC-9: 方法级权限生效
- **Type**: `rule`
- **Given**: 两个用户（有/无 `analytics:view` 权限）
- **When**: 分别请求 `/api/analytics/sales-summary`
- **Then**: 有权限 200，无权限 403
- **Pass Condition**: 状态码区分
- **Evidence**: 后端测试

### AC-10: 前端登录页支持验证码 + 注册入口
- **Type**: `rule`
- **Given**: 访问 `/login`
- **When**: 渲染登录页
- **Then**: 显示图形验证码图片（可点击刷新）与输入框、注册入口；`VITE_DEMO_AUTH` 默认关闭
- **Pass Condition**: 元素存在
- **Evidence**: 组件测试 + 截图

### AC-11: 前端 401 刷新真实联调
- **Type**: `rule`
- **Given**: access token 过期、refresh token 有效
- **When**: 前端发起受保护请求
- **Then**: 自动调 `/api/auth/refresh` 并重放原请求成功；refresh 也失效则跳 `/login`
- **Pass Condition**: 链路通过
- **Evidence**: http 层单测（mock 后端）+ 手动联调记录

### AC-12: 看板后端聚合接口
- **Type**: `rule`
- **Given**: 导入 init.sql 种子数据
- **When**: 请求四个 `/api/analytics/*` 接口
- **Then**: 均返回 200 与正确聚合 JSON（汇总含销售额/订单量等；趋势按日期；排行按门店；Top 按商品）
- **Pass Condition**: 数据正确
- **Evidence**: 后端测试 + 接口返回

### AC-13: 前端看板页渲染
- **Type**: `rule`
- **Given**: 登录后访问 `/analytics`
- **When**: 页面加载
- **Then**: 渲染 KPI 卡片 + ≥3 个 ECharts 图表；加载/空/错误态均有表现
- **Pass Condition**: 元素渲染且无报错
- **Evidence**: 组件测试 + 截图

### AC-14: 看板 AI 联动入口
- **Type**: `rule`
- **Given**: 看板页
- **When**: 点击「用 AI 分析」
- **Then**: 跳转到聊天页并预填（或发送）基于当前数据的分析 prompt
- **Pass Condition**: 跳转且 prompt 带入
- **Evidence**: 手动验证 + 测试

### AC-15: 前端 http 层单测覆盖
- **Type**: `rule`
- **Given**: 运行前端测试
- **When**: 执行 `npm run test -- --run`
- **Then**: 存在覆盖并发排队、失败重试+退避、同 requestKey 竞态取消、401 合并刷新、unwrap 解包的测试且全部通过
- **Pass Condition**: 测试存在且通过
- **Evidence**: 测试文件 + 运行输出

### AC-16: 前端组件测试
- **Type**: `rule`
- **Given**: 运行前端测试
- **When**: 执行测试
- **Then**: 至少 3 个组件测试（LoginPage / MessageBubble / Composer）通过
- **Pass Condition**: 数量与通过
- **Evidence**: 测试运行输出

### AC-17: 后端测试全绿
- **Type**: `rule`
- **Given**: 后端代码
- **When**: `mvn test`
- **Then**: 全部通过，含鉴权与看板新增用例
- **Pass Condition**: BUILD SUCCESS
- **Evidence**: mvn 输出

### AC-18: 全链路构建测试通过
- **Type**: `rule`
- **Given**: 仓库
- **When**: 依次执行前端 lint/test/build 与后端 test
- **Then**: 全部退出码 0
- **Pass Condition**: 四项均通过
- **Evidence**: 命令输出

### AC-19: 看板视觉设计质量
- **Type**: `rubric`
- **Dimension**: 看板页视觉完成度与去模板化
- **Scale**: 1-5
- **Anchors**: 1 = 纯模板/换色不换骨架；3 = 中规中矩但无独特性；5 = 有明确签名元素、信息层级清晰、图表与配色体系统一、明显区别于通用后台模板
- **Pass Threshold**: >= 4
- **Evidence**: 设计方案文档 + 看板截图

### AC-20: 文档完整度
- **Type**: `rubric`
- **Dimension**: README 与项目文档对新接手者的友好度
- **Scale**: 1-5
- **Anchors**: 1 = 缺失或无法启动；3 = 能启动但缺架构图/截图/默认账号；5 = 架构清晰、截图齐全、新同学可独立启动并演示
- **Pass Threshold**: >= 4
- **Evidence**: README.md

### AC-21: 代码可维护性
- **Type**: `rubric`
- **Dimension**: 前后端代码分层、命名、去重
- **Scale**: 1-5
- **Anchors**: 1 = 混乱/大量重复/魔法数；3 = 基本可读但有明显可优化处；5 = 分层清晰、命名规范、常量归类、无明显重复
- **Pass Threshold**: >= 4
- **Evidence**: 独立 code-review 报告

## Open Questions
- [ ] 验证码方案确认：采用「图形验证码（必选）+ 手机验证码通道（dev 固定 666666、prod 预留）」是否 OK？还是只需图形验证码？
- [ ] 看板图表范围：默认 KPI + 趋势 + 区域对比 + 门店排行 + 商品 Top，是否需要再加（如转化率漏斗/同环比）？
- [ ] GitHub 推送：本机是否已配置 GitHub 凭证？若推送失败需要你授权登录。
- [ ] frontend-design：确认先尝试安装该 skill；无法安装则按方法论手动实现？
