# 独立审查报告（Task 25）

- **审查日期**：2026-12-07
- **审查范围**：`a004092..HEAD`（全部加固提交）
- **审查方式**：只读独立审查代理（新上下文，不参与实现），结合 `git diff` 与文件全文核查，不修改任何文件
- **结论**：**通过**（P0 已修复，P1 已修复，P2 已记录并给出处置）

---

## 一、审查发现与处置

### P0 阻断（已修复）

| # | 问题 | 证据 | 处置 |
| --- | --- | --- | --- |
| P0-1 | 全栈 compose 首启必然失败：`init.sql` 先建表，Flyway 见「非空 schema 且无 history 表」直接报错 | `compose.yml` 挂载 `init.sql` 至 `docker-entrypoint-initdb.d`；`application.yml` `flyway.enabled: true` 无 baseline | `application.yml` 增加 `baseline-on-migrate: true` + `baseline-version: 0`；`V1__create_conversation_tables.sql` 改为 `CREATE TABLE IF NOT EXISTS`，使其在「空库」与「已由 init.sql 建表」两种场景均可执行 |
| P0-2 | JWT 弱默认密钥可用仓库公开值伪造 admin token | `application.yml` 内嵌 dev 默认 secret；`compose.yml` 原先也提供默认值 | 新增 `application-prod.yml` 的 `app.auth.jwt.secret: ${JWT_SECRET:}`（无默认值，`JwtTokenProvider` 校验 ≥32 字节，缺失即启动失败）；`compose.yml` 改为 `${JWT_SECRET:?...}`，未配置直接报错并提示 |

### P1 应修（已修复）

| # | 问题 | 证据 | 处置 |
| --- | --- | --- | --- |
| P1-1 | 匿名访问 `/api/auth/me`、`/logout` 返回 500 而非 401 | `SecurityConfig` 原 `requestMatchers("/api/auth/**").permitAll()` | 收窄为仅放行 `/api/auth/{login,register,refresh,captcha}`，其余认证接口需登录态 |
| P1-2 | 生产构建未固定前端 env：`VITE_DEMO_AUTH` 缺省即 demo；`.env.production` 被 `.gitignore` 忽略 | `LoginPage.tsx` 原 `!== 'false'`；`frontend/.gitignore` 的 `.env.*` | 改为仅显式 `'true'` 才启用演示；`.gitignore` 收窄为 `.env.local` / `.env.*.local`，`.env.development`、`.env.production` 纳入版本控制 |
| P1-3 | 生产 API 前缀重复：`baseURL=/api` 与 `API_PATH`（已含 `/api`）叠加成 `/api/api/...` | `constants/api.ts` 的 `API_PATH` 均以 `/api` 开头；`.env.production` 原为 `/api` | `.env.production` 改为空值（同源 nginx 反代），并在 `.env.example` 注明「baseURL 不要重复填写 /api」 |
| P1-4 | 登录失败的 401 被当作 token 过期，触发刷新并提示「登录已过期」，吞掉「用户名或密码错误」 | `http.ts` 401 分支仅排除 `refresh` | 排除全部认证入口（login/register/captcha/refresh）不做刷新 |
| P1-5 | 无权限参数校验：`limit=-1` 触发 SQL 语法错 500 | `AnalyticsController` 直传 `limit` | 统一 `clampDays(1..365)`、`clampLimit(1..100)` |

### P2 建议（记录，部分接受为已知限制）

| # | 问题 | 处置 |
| --- | --- | --- |
| P2-1 | `http.ts` 响应拦截器无条件 `pendingControllers.delete(key)`，旧请求迟到错误可能删除新请求的控制器 | **已知限制**：仅影响极端并发下的竞态取消精度，不影响数据正确性；后续可用「控制器身份比对」优化 |
| P2-2 | refresh token 明文入库、查-撤销-签发非原子 | **已知限制**：作品集范围内保持实现简单，已在鉴权设计中作为演进项记录（哈希存储 + 乐观锁） |
| P2-3 | `JwtAuthFilter` 每请求查角色/权限（2~3 次 SQL） | **已知限制**：当前数据量小；演进项为请求级缓存或 Redis 缓存权限 |
| P2-4 | 容器演示 `SEED_ADMIN_ENABLED=true` 会重置 admin 密码为 666666 | **有意为之**：仅用于一键演示；README 已注明生产应 `SEED_ADMIN_ENABLED=false` 并自建管理员 |

### 复核为「不成立」

- 「`frontend/package.json` 缺 echarts / testing-library / jsdom / axios-mock-adapter」：经核对当前 `package.json`，上述依赖均在 `dependencies` / `devDependencies` 中，判定为误报。

---

## 二、审查确认的良好实践

- 日期区间在 Java 侧计算正确：本期含当天，上期与本期等长。
- `AnalyticsMapper` 全部使用 `#{}` 参数化，无 SQL 注入。
- 除零与「上期为 0」已处理，增长率返回 `null` 而非异常。
- ECharts 按需注册齐全（line / bar / grid / tooltip / legend / canvas）。
- `Suspense` 仅包裹懒加载看板，无无限 loading。
- `AnalyticsIntegrationTest` 为真实聚合断言（420 / 260 / 27 / 2 / 2），非假测试。
- dev 固定验证码经 `application-prod.yml` 置空，仅 dev 生效。

---

## 三、修复后验证

| 检查项 | 结果 |
| --- | --- |
| `npm run lint` | exit 0（0 warning） |
| `npm run test -- --run` | 31/31 通过 |
| `npm run build` | exit 0，全部 chunk < 1000kB（index 93.6 / react 204.6 / antd 917.4 / markdown 346.0 / echarts 552.4 懒加载） |
| `./mvnw -B test` | 11/11 通过，BUILD SUCCESS |

> 说明：本沙箱无 Docker/Python，`docker compose up` 与镜像构建未在本机执行；P0-1 的 Flyway 修复依据 Spring Boot 官方行为与脚本幂等性推导，建议用户首次在本机执行一次 `docker compose up -d --build` 做最终确认。
