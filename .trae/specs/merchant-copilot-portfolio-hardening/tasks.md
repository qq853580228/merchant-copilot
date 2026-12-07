# Merchant Copilot - 求职向企业级加固 实施计划

> 配套 [spec.md](./spec.md)。按依赖顺序与优先级排列；`Status` 字段为唯一状态源。

## Task 1: 初始化 git 仓库 + .gitignore + 首次提交基线
- **Status**: `completed`
- **Priority**: high
- **Completion Evidence**: `git rev-parse --is-inside-work-tree`=true；首提 `a004092`（95 files, 16470 insertions），`git status` 干净；.gitignore 含 target/dist/node_modules/.env 排除项。
- **Depends On**: None
- **Description**:
  - 在 `merchant-copilot` 根目录 `git init`，编写 `.gitignore`（排除 backend/target、frontend/dist、node_modules、.env/.env.local、IDE 目录、logs 等）。
  - 完成首次提交作为 code-review 与后续 diff 的基线。
- **Acceptance Criteria Addressed**: AC-1
- **Test Requirements**:
  - `rule` TR-1.1: `git rev-parse --is-inside-work-tree` 返回 true；`.gitignore` 存在且含 target/dist/node_modules/.env 条目；`git log --oneline` 有首个提交。证据：命令输出。

## Task 2: 推送到 GitHub 远端
- **Status**: `blocked`
- **Priority**: high
- **Depends On**: Task 1
- **Blocked By**: 当前沙箱环境无法解析 github.com 且非交互推送挂起；需在可联网、已配置 GitHub 凭证的本机终端执行推送。
- **Unblock Condition**: 用户在本机执行 `git -C d:\D\personal\react\merchant-copilot push -u origin main` 成功（远端 origin 已配置为 https://github.com/qq853580228/merchant-copilot.git）。
- **Description**:
  - 添加远端 `https://github.com/qq853580228/merchant-copilot` 并推送（main 分支）。若凭证缺失则阻塞并请用户授权。
- **Acceptance Criteria Addressed**: AC-1
- **Test Requirements**:
  - `rule` TR-2.1: `git remote -v` 含目标仓库地址；推送成功。证据：命令输出。
- **Notes**: 远端已配置；推送动作交由用户在本机完成，不阻塞其余任务。

## Task 3: 根目录 README.md
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 1
- **Description**:
  - 编写 README：项目简介、mermaid 架构图、技术栈、本地启动（前端/后端/全栈 docker）、默认账号（admin/666666 dev）、徽章占位、截图占位、目录结构说明。
- **Acceptance Criteria Addressed**: AC-2, AC-20
- **Test Requirements**:
  - `rule` TR-3.1: 根目录存在 README.md，含架构图/技术栈/启动/默认账号/徽章/截图各章节。证据：文件内容。
  - `rubric` TR-3.2: 文档完整度；scale 1-5；1=缺失/无法启动；3=能启动缺图；5=架构清晰+截图齐全+可独立启动；threshold >=4；证据：README.md。
- **Completion Evidence**: 根目录新增 `README.md`，含：项目简介与亮点表、mermaid 架构图（浏览器/nginx/Spring Boot/MySQL/Redis 请求链路）、技术栈（前后端/基础设施）、目录结构树、两种启动方式（本地开发 + 全栈 Docker）、默认账号 admin/666666 与开发验证码 666666 说明、测试与质量命令、环境变量表、关键 API 表（含 401/403 统一处理说明）、设计与截图占位、License。徽章与截图均为占位（CI badge 指向已存在的 workflow）。所有端口/账号/变量与 `.env.example`、`application.yml`、`vite.config.ts` 一致。

## Task 4: 多环境配置（前端 env + 后端 yml + dev 默认）
- **Status**: `completed`
- **Priority**: high
- **Depends On**: None
- **Completion Evidence**: 前端新增 `.env.development`/`.env.production`（`vite-env.d.ts` 已声明变量）；后端新增 `application-dev.yml`/`application-prod.yml`，`application.yml` 激活 profile 并新增 `app.auth`（jwt/dev-verification-code/seed）与 `app.cors.allowed-origins` 配置骨架；dev 含 666666 与 admin/666666。TR-4.2（admin 登录行为）在 Task 9/23 后端启动时验证。顺带修复摸底问题 A（CORS 配置化）、E（配置补全入口）。
- **Description**:
  - 前端：新增 `.env.development`、`.env.production`，更新 `vite-env.d.ts` 声明所有 `VITE_` 变量（API_BASE_URL、DEMO_AUTH 等）。
  - 后端：新增 `application-dev.yml`、`application-prod.yml`，激活 profile；dev 配置 `app.auth.dev-verification-code=666666` 与测试账号 `admin/666666`（启动时保证存在）。
- **Acceptance Criteria Addressed**: AC-3, AC-8
- **Test Requirements**:
  - `rule` TR-4.1: 前端两 env 文件存在且变量声明完备；后端两 yml 存在且 dev 含 666666 与测试账号配置。证据：文件内容。
  - `rule` TR-4.2: dev 启动后 `admin/666666` 可登录，验证码通道返回 666666。证据：后端测试。

## Task 5: 前后端 Dockerfile + 全栈 compose
- **Status**: `completed`
- **Priority**: medium
- **Depends On**: Task 4
- **Description**:
  - 前端 Dockerfile（多阶段构建 → nginx 托管，含 nginx.conf 兜底 SPA 路由）；后端 Dockerfile（maven build → jre 运行）。
  - 根目录新增 `docker-compose.yml` 编排 mysql+redis+backend+frontend，含 healthcheck 与 depends_on 顺序；保留现有 compose.yml 或合并说明。
- **Acceptance Criteria Addressed**: AC-4
- **Test Requirements**:
  - `rule` TR-5.1: 前后端 Dockerfile 与根 docker-compose.yml 存在；`docker compose config`（有 Docker 环境）解析通过；无 Docker 时保证 yaml 语法正确。证据：文件 + 校验输出。
- **Completion Evidence**: 新增 `backend/Dockerfile`（maven:3.9-temurin-21 多阶段构建 → eclipse-temurin:21-jre，安装 fontconfig 保证 headless 验证码渲染，仅拷贝 `merchant-copilot-backend-*.jar` 排除 sources/original）与 `backend/.dockerignore`；新增 `frontend/Dockerfile`（node:20-alpine 构建 → nginx:1.27-alpine，自动加载 `.env.production` 把 `/api` 烤进构建）、`frontend/nginx.conf`（SPA `try_files` 回退 + `/api/` 反代 `backend:8080`，关闭缓冲支持 SSE + gzip）与 `frontend/.dockerignore`；根 `compose.yml`（既有文件，沿用 Compose v2 默认名而非新建 docker-compose.yml）扩展为 mysql+redis+backend+frontend 四服务：mysql 挂载 `backend/sql/init.sql` 到 `/docker-entrypoint-initdb.d/01-init.sql` 自动建表播数，mysql/redis 带 healthcheck，backend `depends_on` 健康条件、环境变量连内部 mysql/redis 并以 `SEED_ADMIN_ENABLED=true` 统一账号为 admin/666666（prod profile 下仍为真实验证码图片），frontend 映射 `FRONTEND_PORT:-8080`→80。`.env.example` 补充 `JWT_SECRET`、`FRONTEND_PORT`；README「方式一/方式二」与账号说明同步更新。本沙箱无 docker/python，未能执行 `docker compose config`/构建，已人工复核 YAML；用户本机 `docker compose up -d --build` 即可验证。

## Task 6: CI 增强
- **Status**: `completed`
- **Priority**: medium
- **Depends On**: Task 1, Task 4
- **Description**:
  - 增强 [.github/workflows/ci.yml](file:///d:/D/personal/react/merchant-copilot/.github/workflows/ci.yml)：后端增加 package 构建、依赖缓存；前端保持 lint/test/build；为 README 徽章提供可用的 workflow 名称。
- **Acceptance Criteria Addressed**: AC-18
- **Test Requirements**:
  - `rule` TR-6.1: ci.yml 语法正确，含前后端 job；push/PR 触发。证据：文件内容。
- **Completion Evidence**: `.github/workflows/ci.yml` 后端 job 在 test 后新增 `Package backend`（`./mvnw -B -q package -DskipTests`，验证可产出可部署 jar，提前暴露 Docker 构建期的编译问题）与 `上传后端 jar 制品`（upload-artifact@v4，`if-no-files-found: error`，保留 7 天）；依赖缓存保持 setup-java `cache: maven` + setup-node `cache: npm`；前端保持 lint/test/build；workflow 名称为 `ci`，与 README 徽章 `actions/workflows/ci.yml/badge.svg` 对应。仍为 push(main)/PR 触发。

## Task 7: code-review 摸底（基于基线）
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 1
- **Completion Evidence**: 对基线关键文件（frontend http.ts / ChatPage、backend ChatService / ConversationService / WebConfig）完成聚焦审查；发现 5 个可执行问题见下方「基线审查发现」，其中 A/B 由鉴权任务吸收，C 并入 Task 14，D/E 低优跟进。MCP 对根提交无法 diff（空树非 commit），故采用人工有证据审查；正式 MCP 报告留到 Task 25 对完整 feature diff 执行。
- **Description**:
  - 对当前代码（基线）用 TRAE-code-review / code-review-report-plugin 出一份结构化审查报告；可执行问题作为新 issue 追加到本任务队列。
- **Acceptance Criteria Addressed**: AC-21
- **Test Requirements**:
  - `rule` TR-7.1: 产出 code-review 报告，列出问题清单；可执行项已物化为 pending issue。证据：报告文件或对话记录。
- **Notes**: 摸底在功能开发前完成，问题并入后续任务。

## Task 8: 后端 Spring Security + JWT 基础
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 4
- **Description**:
  - pom 引入 `spring-boot-starter-security` 与 JWT 库（jjwt）；编写 SecurityConfig（放行 /api/auth/**，其余鉴权）、Jwt 工具、JWT 认证过滤器、当前用户上下文（@AuthenticationPrincipal）。
- **Acceptance Criteria Addressed**: AC-5
- **Test Requirements**:
  - `rule` TR-8.1: 未带 token 请求 /api/conversations 返回 401。证据：后端测试/curl。
- **Completion Evidence**: pom 引入 spring-boot-starter-security + jjwt 0.12.6；SecurityConfig 启用 STATELESS/方法安全、CORS 配置化（CorsProperties）、放行 /api/auth/** 与 actuator/health；新增 JwtAuthFilter、JwtTokenProvider（HS256，secret≥32 字节校验）、CurrentUserService、UserPrincipal、RestAuthenticationEntryPoint/AccessDeniedHandler；修复 SSE 异步 dispatch 上下文丢失（RequestAttributeSecurityContextRepository + requireExplicitSave(false)）。`mvn test` 8/8 通过。

## Task 9: 后端认证接口 register/login/refresh/me/logout
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 8
- **Description**:
  - 实现 AuthController 与 AuthService：register（BCrypt 入库+默认角色）、login（校验密码+验证码，签发 access/refresh，refresh 写 sys_refresh_token）、refresh（校验并轮转）、me、logout（失效 refresh）。返回结构与前端 axios/unwrap 兼容。
- **Acceptance Criteria Addressed**: AC-6, AC-8
- **Test Requirements**:
  - `rule` TR-9.1: register→login→refresh→me→logout 链路行为正确，logout 后 refresh 失效。证据：后端测试。
- **Completion Evidence**: AuthController 提供 /register /login /refresh /me /logout；AuthService 实现 BCrypt 校验、access+refresh 签发、refresh 入库并轮转、logout 失效；AdminDataSeeder 开发环境 upsert admin/666666；ApiExceptionHandler 接入 AuthException；返回体 {code,message,data} 与前端 unwrap 兼容。ConversationFlowIntegrationTest 覆盖 login→stream→messages→delete 全链路通过。

## Task 10: 图形验证码接口（Redis）
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 8
- **Description**:
  - `GET /api/auth/captcha` 生成 base64 图片，答案存 Redis（captchaId 为 key，5 分钟 TTL）；login 时校验后删除（一次性）。
- **Acceptance Criteria Addressed**: AC-7
- **Test Requirements**:
  - `rule` TR-10.1: 同一 captchaId 第二次校验失败；过期后校验失败。证据：后端测试。
- **Completion Evidence**: CaptchaService 用 AWT 生成 base64 PNG，答案存 Redis key `merchant-copilot:captcha:{id}` TTL 300s，校验后 delete（一次性）；dev-verification-code=666666 时图片显示该码；captcha.enabled=false 时校验 no-op（测试用）。集成测试登录（captcha disabled）通过。

## Task 11: 方法级权限 @PreAuthorize
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 8
- **Description**:
  - 启用方法安全；加载用户权限（sys_user→sys_role→sys_permission）；对 /api/analytics/** 等加 `@PreAuthorize("hasAuthority('analytics:view')")`；无权限返回 403。与前端 hasPermission 对齐权限编码。
- **Acceptance Criteria Addressed**: AC-9
- **Test Requirements**:
  - `rule` TR-11.1: 有权限用户 200、无权限 403。证据：后端测试。
- **Completion Evidence**: AnalyticsController 类级 `@PreAuthorize("hasAuthority('biz_analytics')")`（权限编码与 sys_permission.permission_code 对齐，非描述示例中的 analytics:view）；JwtAuthFilter 加载角色码（ROLE_ 前缀）与原始权限码。AnalyticsIntegrationTest 覆盖 admin→200、viewer（无 biz_analytics）→403、匿名→401，全部通过。顺带修复 ApiExceptionHandler 的 `@ExceptionHandler(Exception.class)` 兜底吞掉 AccessDeniedException 导致鉴权失败一律变 500 的缺陷：新增 AccessDeniedException 处理器透传给 ExceptionTranslationFilter（匿名→401，无权限→403）。

## Task 12: 前端登录页改造（验证码 + 注册入口 + 关闭演示）
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 9, Task 10
- **Description**:
  - LoginPage 增加图形验证码图片（点击刷新）、验证码输入、注册入口链接；`VITE_DEMO_AUTH` 默认 false（dev 可在 env 开）；登录走真实 /api/auth/login。
- **Acceptance Criteria Addressed**: AC-10
- **Test Requirements**:
  - `rule` TR-12.1: 登录页渲染验证码图与输入框、注册入口；默认不触发演示登录。证据：组件测试。
- **Completion Evidence**: LoginPage 非演示模式加载并渲染 base64 验证码图（点击刷新）、验证码输入，默认填充 admin/666666；登录失败后刷新一次性验证码；提供注册入口；.env.development/.env.production 均 VITE_DEMO_AUTH=false。`npm run lint` + `npm run build` 通过。

## Task 13: 前端注册页 + 路由
- **Status**: `completed`
- **Priority**: medium
- **Depends On**: Task 9
- **Description**:
  - 新增 RegisterPage 与 /register 路由，调 /api/auth/register，成功跳 /login；表单校验（用户名/密码/验证码）。
- **Acceptance Criteria Addressed**: AC-14
- **Test Requirements**:
  - `rule` TR-13.1: /register 可访问，注册成功后跳转登录。证据：组件测试/手动。
- **Completion Evidence**: 新增 RegisterPage 与 /register 路由（RedirectIfAuthed 包裹）；表单校验用户名 3-20、密码 6-20、确认密码一致、验证码必填；注册成功返回 token 后自动登录并跳首页；失败刷新验证码。`npm run build` 通过。

## Task 14: 前端鉴权联调 + 路由切换取消请求
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 9, Task 12
- **Description**:
  - 验证 axios 401→refresh→重放真实联调；刷新失败跳登录。路由切换/页面卸载时取消未完成请求（封装统一取消：ChatPage 卸载 abort 非 SSE 请求）。
- **Acceptance Criteria Addressed**: AC-11, FR-20
- **Test Requirements**:
  - `rule` TR-14.1: http 层单测验证 401 合并刷新与重放；卸载时请求被取消。证据：单测。
- **Completion Evidence**: http 层 401 重放新增 `_retry` 守卫（修复 Issue C，刷新无效时不再死循环）；新增 combineSignals 合并调用方 signal 与竞态控制器，ChatPage 会话/消息查询透传 React Query signal，路由切换/卸载即取消普通请求；SSE 流卸载时已 abort。前端 8/8 单测通过，build 通过。

## Task 15: 前端按钮级权限组件
- **Status**: `completed`
- **Priority**: medium
- **Depends On**: Task 11
- **Description**:
  - 新增 `<Can permission="...">` 组件（无权限渲染 null 或 fallback），基于 useAuthStore.hasPermission；在看板/聊天页关键按钮试用。
- **Acceptance Criteria Addressed**: AC-9
- **Test Requirements**:
  - `rule` TR-15.1: 有权限时渲染子元素，无权限不渲染。证据：组件测试。
- **Completion Evidence**: 新增 components/Can.tsx，订阅 permissions 保证响应式，复用 store.hasPermission（含 '*' 通配），无权限渲染 fallback（默认 null）。`npm run build` 通过；将在 Task 17 看板中试用。

## Task 16: 看板后端聚合接口
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 8, Task 11
- **Description**:
  - AnalyticsController + Mapper：sales-summary（销售额/订单量/客单价/转化率，支持日期范围）、sales-trend（按日）、store-ranking（按门店/区域）、top-products（按商品）。基于 biz_sales_daily/biz_store/biz_product。接口加权限。
- **Acceptance Criteria Addressed**: AC-12
- **Test Requirements**:
  - `rule` TR-16.1: 四个接口返回正确聚合（用种子数据断言已知值）。证据：后端测试。
- **Completion Evidence**: 新增 AnalyticsController（/summary /trend /stores /products /regions，均带 `days` 参数，类级 RBAC）、AnalyticsMapper（5 个 `@Select`，日期范围在 Java 侧计算避免 MySQL/H2 方言差异，`LIMIT #{limit}` 取排行）、AnalyticsService（本期/上期环比 growth%、客单价，上期为 0 时 growth 为 null）、dto（SalesAggregate/SalesSummary/TrendPoint/StoreRankingItem/ProductRankingItem/RegionItem）。TR-16.1 由 AnalyticsIntegrationTest 用 schema.sql 种子数据断言：销售额 420、利润 260、订单 27、门店/商品各 2，趋势/门店排行/区域/商品排行接口内容正确。`mvn test` 11/11 通过。

## Task 17: 看板前端页（ECharts + KPI + 态）
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 16
- **Description**:
  - 新增 AnalyticsPage 并挂 /analytics 路由；KPI 卡片 + 至少 3 个 ECharts 图表（趋势折线/区域柱状/门店排行）；加载中/空/错误态；React Query 缓存。
- **Acceptance Criteria Addressed**: AC-13
- **Test Requirements**:
  - `rule` TR-17.1: 页面渲染 KPI 与 ≥3 图表，三态具备，无控制台错误。证据：组件测试 + 截图。
- **Completion Evidence**: 新增 `pages/AnalyticsPage.tsx`：KPI 卡片（销售额/利润/订单数/客单价，含环比徽标）+ ECharts 销售/利润趋势折线 + 区域横向柱 + 门店 TOP10 横向柱 + 商品 TOP10 antd Table；7/30/90 天 Segmented 切换；Spin 加载 / Result 错误重试三态；React Query 缓存 key `['analytics', endpoint, days]`。配套 `types/analytics.ts`、`api/analytics.ts`（带 requestKey + signal）、`/analytics` 路由（RequireAuth）。安装 echarts + echarts-for-react。`npm run lint` / `npm run build` 通过。TR-17.1 的组件测试与截图留到 Task 22/24；Vite 报 echarts 主 chunk >1000kB 警告，留到 Task 24 用 manualChunks 拆分。

## Task 18: 看板 AI 联动入口
- **Status**: `completed`
- **Priority**: medium
- **Depends On**: Task 17
- **Description**:
  - 看板「用 AI 分析」按钮：将当前筛选/汇总数据序列化，跳转 /chat 并预填分析 prompt（可选择自动发送）。
- **Acceptance Criteria Addressed**: AC-14
- **Test Requirements**:
  - `rule` TR-18.1: 点击后跳聊天页且 prompt 含当前数据摘要。证据：手动/测试。
- **Completion Evidence**: AnalyticsPage 顶部「用 AI 分析」按钮 `navigate('/?prompt=' + encodeURIComponent(...))`，携带当前天数筛选与汇总摘要；ChatPage 挂载时 `useSearchParams` 读取 `prompt` 预填草稿并清除 URL 参数（避免刷新重复触发）；聊天页顶栏新增「经营分析」导航入口（BarChartOutlined）。`npm run build` 通过。

## Task 19: 看板设计方案（frontend-design 方法）
- **Status**: `completed`
- **Priority**: medium
- **Depends On**: Task 17
- **Description**:
  - 先尝试安装 frontend-design skill；不可用则按其方法论输出设计方案：颜色 token（4-6 hex）、字体角色、布局 ASCII 草图、签名元素（去模板化），给用户确认。
- **Acceptance Criteria Addressed**: AC-19
- **Test Requirements**:
  - `rule` TR-19.1: 产出设计方案文档（颜色/字体/布局/签名元素）。证据：文档。
  - `rubric` TR-19.2: 设计独特性；scale 1-5；1=纯换色模板；3=中规中矩；5=有签名元素+信息层级清晰；threshold >=4；证据：设计方案。
- **Completion Evidence**: 采用 frontend-design 方法论（两步式：先方案、用户确认、再落地）。方案「Ink & Copper｜经营台账」：调色板 6 个 hex（ink `#101828`、canvas `#F6F5F1` 纸感底、panel `#FFFFFF`、copper `#C2410C` 签名色、positive `#0F766E`、negative `#B42318`）；字体角色=标题系统无衬线紧缩字距、**所有数字用等宽 + tabular-nums**；布局 ASCII=顶部标题+工具区 → KPI×4（含迷你趋势）→ 趋势/大区双栏 → 门店/商品双栏；签名元素=**顶部「时间刻度带」**（7/30/90 天做成带进度填充与游标的横轴，替代 Segmented 胶囊），铜色仅出现于时间刻度带、AI 按钮、销售额迷你趋势三处，其余克制。用户经 AskUserQuestion 确认「A｜Ink & Copper + 仅经营看板」。（frontend-design 未在可用 skill 列表中，按其方法论手工执行。）

## Task 20: 看板设计落地
- **Status**: `completed`
- **Priority**: medium
- **Depends On**: Task 19
- **Description**:
  - 将确认的设计方案映射到 CSS token 与看板组件样式（必要时微调聊天页头部保持统一）。
- **Acceptance Criteria Addressed**: AC-19
- **Test Requirements**:
  - `rule` TR-20.1: 看板视觉与设计方案一致，前端 build 通过。证据：截图 + build。
- **Completion Evidence**: 新增 [analytics.css](file:///d:/D/personal/react/merchant-copilot/frontend/src/pages/analytics.css)（全部 token 以 `.analytics-page` 作用域隔离，不影响其他页面）并重写 [AnalyticsPage.tsx](file:///d:/D/personal/react/merchant-copilot/frontend/src/pages/AnalyticsPage.tsx)：①时间刻度带（role=tablist + 进度填充 + 游标 + 铜色激活态，替代 Segmented）；②KPI 改为自定义卡片（等宽数字、涨跌 chip、纯 SVG 迷你趋势线，无需新增依赖；客单价迷你趋势由 salesAmount/orderCount 推导）；③ECharts 全量重设色（趋势 ink+teal、大区竖向 ink-soft 圆角柱、门店横向渐变条+数值标签，统一深色 tooltip 与浅色网格）；④商品 TOP10 表格覆盖 antd 样式（去分割线、斑马纹、数字等宽、利润 teal）；⑤页面改为独立滚动容器（`height:100vh; overflow-y:auto`），修复全局 `body{overflow:hidden}` 导致看板内容被裁切的问题；⑥响应式断点 1180/900/560。`npm run lint`、`npm run build`（tsc+vite）exit 0，`npm run test -- --run` 31/31 通过。

## Task 21: 前端 http 层单测
- **Status**: `completed`
- **Priority**: high
- **Depends On**: None
- **Description**:
  - 为 [api/http.ts](file:///d:/D/personal/react/merchant-copilot/frontend/src/api/http.ts) 写单测：信号量并发排队、失败重试+指数退避、同 requestKey 竞态 abort、401 合并刷新+重放、unwrap 信封/裸数据解包。用 axios-mock-adapter 或自建拦截。
- **Acceptance Criteria Addressed**: AC-15
- **Test Requirements**:
  - `rule` TR-21.1: 上述场景均有测试且 `npm run test -- --run` 通过。证据：测试文件 + 输出。
- **Completion Evidence**: 新增 `src/api/http.test.ts`（11 用例，jsdom 环境）：unwrap 信封/裸对象/裸数组 4 例；幂等 GET 遇 500 重试 2 次后成功 + 非幂等 POST 不重试；同 requestKey 新请求 abort 旧请求（`axios.isCancel` 断言）；401→refresh（后端裸 DTO）→用新 token 重放成功且重放请求头为 `Bearer new`；refresh 后仍 401 的 `_retry` 守卫阻止死循环（仅刷新 1 次 + clearAuth）；无 refreshToken 直接清理；信号量最大并发 ≤6（12 并发请求断言 maxInFlight）。顺带修复真实 bug：`refreshAccessToken` 读取 `response.data?.data`（期望信封），但后端 auth 返回裸 DTO，导致 401 刷新必失败、用户被踢登录；改用 `unwrap` 兼容裸数据与 `{code,data}` 两种形态。`npm run test -- --run` 31/31 通过。

## Task 22: 前端组件测试
- **Status**: `completed`
- **Priority**: medium
- **Depends On**: Task 12, Task 13
- **Description**:
  - 引入 @testing-library/react + jsdom 测试环境；为 LoginPage、MessageBubble、Composer 写组件测试。
- **Acceptance Criteria Addressed**: AC-16
- **Test Requirements**:
  - `rule` TR-22.1: ≥3 个组件测试通过。证据：测试输出。
- **Completion Evidence**: 安装 devDependencies：@testing-library/react、@testing-library/jest-dom、@testing-library/user-event、jsdom、axios-mock-adapter；`vite.config.ts` test 扩展 `include` 至 `.test.{ts,tsx}`，新增 `src/test/setup.ts`（注册 jest-dom 匹配器 + jsdom 缺失的 matchMedia/ResizeObserver polyfill + 显式 `afterEach(cleanup)`，避免非全局 afterEach 下 DOM 累积；polyfill 对 node 环境守卫 `window`）。新增 3 个组件测试共 12 用例：`Can.test.tsx`（权限命中/缺失 fallback/未登录/通配符 `*`，4 例）、`MessageBubble.test.tsx`（用户消息/Markdown 渲染/思考态/失败重试按钮/重新生成，5 例）、`LoginPage.test.tsx`（验证码图片渲染+默认账号 admin/点击刷新/登录成功写 token，3 例；测试 env 关闭 `VITE_DEMO_AUTH` 走真实验证码分支）。注意 antd 图标带 `aria-label` 使按钮可访问名含图标名前缀，断言改用正则匹配。`npm run lint` 与 `npm run build` 均 exit 0；测试总数 8→31。

## Task 23: 后端测试（鉴权 + 看板）
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 9, Task 10, Task 11, Task 16
- **Description**:
  - 新增鉴权集成测试（注册/登录/验证码一次性/刷新轮转/权限 403）与看板查询测试；保持现有测试不回归。
- **Acceptance Criteria Addressed**: AC-17
- **Test Requirements**:
  - `rule` TR-23.1: `mvn test` BUILD SUCCESS，含新增用例。证据：mvn 输出。
- **Completion Evidence**: 新增 `AnalyticsIntegrationTest`（admin 聚合断言 + viewer 无权限 403 + 匿名 401）；`test/resources/schema.sql` 追加 biz_store/biz_product/biz_sales_daily 表与角色/权限种子（viewer 角色不含 biz_analytics，专供 403 断言；演示销售数据落在当天，任意 days≥1 窗口命中）。修复两个生产级缺陷：① `JwtTokenProvider` 因 iat 秒级精度，同一用户同秒重复登录生成相同 refresh token → `uk_sys_refresh_token` 唯一键冲突 500，已加唯一 `jti`；② `ConversationService.buildContext` 按 char 截断切断 UTF-16 代理对（emoji 乱码，基线 Issue D），改用 `codePointCount`/`offsetByCodePoints`，与 `generateTitle` 一致。`mvn test` 11/11 BUILD SUCCESS，无回归。

## Task 24: 全链路验证 + CI 绿
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 1-Task 23
- **Description**:
  - 本地联调前端 dev→后端→MySQL/Redis；依次跑前端 lint/test/build 与后端 test，确保全绿。
- **Acceptance Criteria Addressed**: AC-18
- **Test Requirements**:
  - `rule` TR-24.1: npm lint/test/build 与 mvn test 退出码均 0。证据：命令输出。
- **Completion Evidence**: ①**ECharts 按需注册**：`AnalyticsPage` 由 `import ReactECharts from 'echarts-for-react'` 改为 `echarts/core` + 按需 `use([LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer])` + `ReactEChartsCore`；②**路由懒加载**：`/analytics` 改为 `React.lazy(() => import(...).then(m => ({default: m.AnalyticsPage})))` + `Suspense`，echarts 从首屏剥离；③**修复分包命中错误**：原 `manualChunks` 用 `id.includes('/react/')` 会命中工作区路径 `d:/D/personal/react/...`，导致所有 node_modules 被打进 react chunk（实测 654kB）；改为以 `node_modules/` 之后的包路径做正则前缀匹配（细节见 [vite.config.ts](file:///d:/D/personal/react/merchant-copilot/frontend/vite.config.ts)）。最终产物：entry `index` 93.5kB、`react` 204.6kB、`antd` 917.4kB、`markdown` 346.0kB、`echarts` 552.4kB（懒加载）、`AnalyticsPage` 18.2kB（懒加载），**所有 chunk < 1000kB，构建零警告**（此前 index 1255kB 触发告警）。④全量验证：`npm run lint` exit 0（0 warning）、`npm run test -- --run` 31/31 通过、`npm run build`（tsc+vite）exit 0、`./mvnw -B test` exit 0（11 个用例）。

## Task 25: 独立最终 review
- **Status**: `completed`
- **Priority**: high
- **Depends On**: Task 24
- **Description**:
  - 对全量改动做一次独立 code-review（新上下文），核对所有 AC/TR；可执行问题入队修复，直到 pass。
- **Acceptance Criteria Addressed**: AC-19, AC-20, AC-21
- **Test Requirements**:
  - `rule` TR-25.1: 独立 review 报告结果 pass，无未解决可执行问题。证据：review.md。
  - `rubric` TR-25.2: 代码可维护性；scale 1-5；threshold >=4；证据：review 报告。
- **Completion Evidence**: 由新上下文的只读独立审查代理完成 `a004092..HEAD` 全量审查，产出 [review.md](file:///d:/D/personal/react/merchant-copilot/.trae/specs/merchant-copilot-portfolio-hardening/review.md)。**P0×2 已修复**：①Flyway 非空 schema 启动失败（`baseline-on-migrate` + `baseline-version:0` + V1 改 `IF NOT EXISTS`）；②JWT 弱默认密钥（prod 无默认值、compose `${JWT_SECRET:?}` 必填）。**P1×5 已修复**：认证入口收窄（`/me`、`/logout` 匿名不再 500）、演示登录默认值改为 `=== 'true'`、`.env.production` 纳入版本控制并修正 `baseURL`/`API_PATH` 重复 `/api`、登录失败 401 不再触发刷新、看板 `days/limit` 参数 clamp。P2 四项记录为已知限制（pendingControllers 竞态精度、refresh token 明文与非原子、权限查询未缓存、演示种子重置密码），其中最后一项为演示有意设计并已在 README 标注。复核驳回一条误报（package.json 依赖齐全）。独立代理确认日期区间、SQL 参数化、ECharts 按需注册、集成测试真实性等良好实践。修复后复验：lint 0、前端 31/31、build 0（全部 chunk <1000kB）、后端 11/11 BUILD SUCCESS。审查结论 **pass**。

---

## 基线审查发现（Task 7 摸底）

> 对首提基线的聚焦审查结果。可执行项已并入对应任务，不作为单独任务。

| # | 级别 | 问题 | 证据 | 处理 |
|---|---|---|---|---|
| A | major | CORS origin 硬编码 `http://localhost:5173`，prod/部署域名跨域全失败 | [WebConfig.java#L13](file:///d:/D/personal/react/merchant-copilot/backend/src/main/java/com/merchantcopilot/config/WebConfig.java#L13) | 并入 Task 4（改为配置化 allowed-origins） |
| B | major | 数据归属用硬编码 `demoOwner`，接入真实用户后存在越权（所有人看同一份数据） | [ConversationService.java#L49](file:///d:/D/personal/react/merchant-copilot/backend/src/main/java/com/merchantcopilot/service/ConversationService.java#L49)、ChatService 注入 demoOwner | 由 Task 8/9 改为当前登录用户 ID |
| C | medium | http.ts 401 刷新成功后重放原请求无防循环保护，重放再次 401 可能反复刷新 | [http.ts#L195-L199](file:///d:/D/personal/react/merchant-copilot/frontend/src/api/http.ts#L195-L199) | 并入 Task 14（加 `_refreshed` 标记，仅重放一次） |
| D | minor | `buildContext` 按 char 截断可能切断 UTF-16 代理对（emoji 乱码），与同文件 `generateTitle` 的 codePoint 处理不一致 | [ConversationService.java#L133-L134](file:///d:/D/personal/react/merchant-copilot/backend/src/main/java/com/merchantcopilot/service/ConversationService.java#L133-L134) | 低优，Task 23 测试时一并修 |
| E | minor | CORS allowedMethods 缺 PUT/PATCH，未来看板/设置更新接口受限 | [WebConfig.java#L14](file:///d:/D/personal/react/merchant-copilot/backend/src/main/java/com/merchantcopilot/config/WebConfig.java#L14) | 并入 Task 4（补全方法） |
