---
description: 完成本任务后：核对完成标准 → 提交 → 自动开新窗口执行下一个任务（Token 节省协议）
---

按以下步骤执行，全程只读 `docs/PRODUCT_PLAN.md`，不要通读仓库：

## 1. 核对当前任务完成标准

- 找到进度看板中**本次会话执行的任务**（用户会话中提到过的 T 编号；若已全部勾选则跳到第 2 步）。
- 未勾选则逐条核对该任务的「验收」项：
  - 本地测试命令实际运行且全绿（后端 `cd backend && mvn test`，前端 `cd frontend && npm run test -- --run`——注意用系统 `mvn`，`./mvnw` 缺 wrapper jar）；
  - 改动已提交 git（commit message 含 `Co-Authored-By: Claude Code <noreply@anthropic.com>`）。
- 全部满足 → 将看板该项改为 `[x]` 并提交；**不满足则停止本命令**，向用户报告缺什么，不要开新窗口。

## 2. 找到下一个任务

- 在看板中取**第一个 `[ ]`** 任务，记录其编号（如 T0.2）。
- 若它与刚完成的任务同属 🔺 连续组，照常开新会话即可（文件重叠由计划文档保证，无需留在本会话）。
- 若看板已无 `[ ]`：向用户汇报「全部任务完成」，本命令结束。

## 3. 生成开场白并开新窗口

开场白模板（一字不差）：

```
读 docs/PRODUCT_PLAN.md，执行任务 T0.2，只读该任务章节和第 1 章相关小节。不要通读仓库，用 Glob/Grep 按需定位。
```

在仓库根目录用 Bash 执行（Windows，PowerShell 开新窗口并继承当前目录）：

```bash
printf '读 docs/PRODUCT_PLAN.md，执行任务 %s，只读该任务章节和第 1 章相关小节。不要通读仓库，用 Glob/Grep 按需定位。' "T0.2" > .claude/next-kickoff.txt
powershell.exe -NoProfile -Command "Start-Process powershell -ArgumentList '-NoExit','-NoProfile','-Command','Set-Location \"%CD%\"; claude (Get-Content .claude/next-kickoff.txt -Raw)'"
```

（把 `T0.2` 换成实际任务编号；`%CD%` 用 Bash 当前目录的绝对路径替换。）

- 若 `claude` 不在 PATH 或窗口未弹出：降级为把开场白原文展示给用户，让用户手动新开窗口粘贴。
- 成功后告知用户：新窗口已启动 T0.X，**本会话可以关闭**，不要在本会话继续做下一个任务（协议：一任务一会话）。

## 禁止

- 不要在本会话顺手开始下一个任务；
- 不要改动 PRODUCT_PLAN.md 第 1 章的设计冻结内容；
- 测试不绿不提交、不勾选、不开新窗口。
