# CLAUDE.md

商户经营 AI 副驾（Spring Boot 4.2 + Java 21 + React 18 + TS + Vite），面试展示项目 → 正在改造为多租户真产品。

- 任务入口：`docs/tasks/T<号>.md`（一次只做一张卡）
- 全局冻结决策与索引：`docs/PRODUCT_PLAN.md`（只在需要查全局契约时读指定小节，不要通读）
- 本文件与任务卡冲突时以任务卡为准；两者都没写的，**停下来问用户**，不要自行决定。

---

## 0. 开工流程（每个新会话严格按顺序，不许跳步）

1. 只读两个文件：本文件 + 当前任务卡 `docs/tasks/<任务号>.md`。
2. 输出「开工卡」（≤10 行），然后**停下，等用户回「开始」**：

```
任务：T1.1b 流式 tool_calls 循环
将改：ChatService.java（新增 runStream 循环分支）、OpenAiChatModelClient.java（暴露 toolCalls）
验收：./mvnw -q -o test -Dtest=ChatServiceToolCallTest
预算：≤25 万 token / ≤30 次工具调用 / ≤2 次构建 / 90 分钟
不碰：前端、SSE 结构、AnalyticsService、AnalyticsMapper
```

3. 收到「开始」后才允许改文件、跑命令。
4. 任务结束输出「交接卡」（§6）。**未收到「开始」就动手，视为执行不合格。**

---

## 1. 预算铁律（触线即停）

| 项 | 硬上限 |
|---|---|
| 单会话工具调用总数（Read / Grep / Bash / Edit 合计） | 40 次 |
| 同一文件 Read | 1 次；必须带 offset+limit，单次 ≤200 行 |
| Grep 单次阅读量 | ≤10 条匹配行 |
| 构建或测试命令执行 | 2 次；第 3 次必须先停下汇报 |
| 单条命令超时 | 120 秒；超时 kill，汇报，**禁止重跑** |
| 「改 → 测 → 报错 → 再改」循环 | 2 轮 |
| 单会话墙钟时间 | 90 分钟 |

触线动作：输出止损卡（§5）并停止。**禁止「再试一次」「换个思路」「重构一下更干净」「顺手把 XX 也改了」。**

---

## 2. 文件读取协议

- 只读任务卡「改动范围」里列出的文件。清单外的文件需要读，先问一句再读。
- 固定顺序：**Grep 拿行号 → Read 该行 ±40 行 → Edit**。不允许先 Read 整文件再判断相关性。
- 禁止通读整文件；禁止整目录浏览（`ls -R` / `find` / `tree` 一律不做）。
- 禁止无范围通配（`**/*.java`、`src/**`）；Grep 必须限定到具体包目录，并带 `--glob '*.java'` 之类。
- 同一文件本会话只读一次；需要再确认现状时用 `git diff -- 文件路径`。
- 接手别人的半成品时，第一条命令是 `git status --short && git diff --stat`，**不要重读全部历史文件**。

---

## 3. 命令白名单 / 黑名单

**白名单**（只有这些可以自己跑，且必须截断输出）：

```bash
cd backend && ./mvnw -q -o compile                                        2>&1 | tail -20
cd backend && ./mvnw -q -o test -Dtest=XxxTest -DfailIfNoTests=false      2>&1 | tail -30
cd frontend && npx tsc --noEmit                                          2>&1 | tail -20
cd frontend && npx vitest run src/xxx/__tests__/yyy.test.ts              2>&1 | tail -30
git status --short
git diff --stat
git diff -- path/to/File.java
```

**黑名单**（一律不跑，交给用户）：`spring-boot:run`、全量 `./mvnw test`、`npm run build`、`npm run dev`、`docker compose`、`npm install`、`curl` / `wget`、任何浏览器或截图操作、任何 `sleep` / 轮询 / 后台进程 / 等待端口。

补充：`-o` 离线失败（依赖未缓存）时，**不要切在线重试**，直接汇报让用户执行一次。

---

## 4. 编码输出协议

- 只输出 diff 形态：「文件 → 方法或区块 → 改后代码」，未改的行用 `...` 省略，上下文保留 ≤3 行。**禁止贴完整文件。**
- 一次回复只动一个文件族；跨文件改动分多轮，每轮末尾一句话进度。
- 禁止顺手做：调整格式/缩进、补注释、重命名、提取公共方法、加日志、加配置开关、加异常包装、预留扩展点、写"以后可能用到"的抽象。
- 禁止改测试断言、加 `@Disabled`、改测试数据来让测试变绿；测试与实现冲突 → 停下问。
- 只实现任务卡写明的接口/字段/分支，不新增卡外的任何东西。
- 前端样式轻约束：`style={{}}` 只用于动态值（props/state 算出的尺寸、位置、颜色）；静态样式写进 `styles/*.css`（复用 CSS token），hover/媒体查询必须用 CSS，禁止在 JSX 堆静态内联样式。
- 解释文字：每处改动前 ≤1 句。不写原理、不做教学、不复述需求。

---

## 5. 止损卡（原样输出这 4 行，不加别的）

```
卡点：<一句话说明卡在哪>
已排除：<已试过并排除的 ≤3 条>
需要你给：<报错首行 + 文件:行号，或一个明确决策>
下一步建议：<只给一个动作>
```

---

## 6. 交接卡（任务结束时输出，之后立刻停止）

```
任务：T?.? 状态：完成 / 部分完成（不勾选看板）
改动：<文件: 行号范围> ×N
验收：<命令> → 通过 / 未跑（原因）
未做：<无 / 一句话>
```

---

## 7. 人工执行命令（AI 不要主动运行，需要时提示用户跑）

```bash
cd backend && ./mvnw spring-boot:run                    # dev profile，验证码固定 6666
SPRING_PROFILES_ACTIVE=local ./mvnw spring-boot:run     # 零依赖（H2 内存库，无 Redis）
cd backend && ./mvnw test                               # 全量后端测试（仅阶段收官时人工跑）
cd frontend && npm run dev                              # :5173，/api 代理到 :8080
cd frontend && npm run lint                             # --max-warnings 0
cd frontend && npm run test -- --run                    # 全量前端测试（仅阶段收官时人工跑）
cd frontend && npm run build                            # tsc + vite（仅收尾时人工跑）
docker compose up -d postgres redis                      # 仅首次
```