# 规格入口（spec → 任务分解 → 批量建单）

> 指针文档：机制正文在 [dispatch.md:506-517](../docs/dispatch.md#L506)「设计院层：规格 → 任务分解 → 建单」。
> 规格入口**已实现**，不新建组件——本文只做入口说明与操作路径。

## 已实现（指针）

| 组件 | 位置 | 状态 |
|---|---|---|
| 建单 CLI | `ci/plan.mjs`（`--graph` 依赖分层+mermaid / `--dry` 预览 / `--create` 真建） | 【已核验】`ci/plan.mjs:5-7` 用法注释、`:18-19` 标志解析 |
| 宪法门（Spec Kit 第 0 环） | `ci/constitution-gate.mjs`（校验 `docs/specs/<slug>/constitution.md` 存在且五节齐全，否则 exit 1） | 【已核验】`ci/constitution-gate.mjs` 建时实写；`node ci/constitution-gate.mjs --selftest` 四路径自测 |
| 规格模板 | `docs/specs/_template/{spec,design,tasks,constitution}.md` + `contracts/` | 【已核验】目录实存 |
| 现成样例 | `docs/specs/ledger/`（T1→T2a/T2b→T3，集成验收 `VERDICT: PASS`；含 `constitution.md` 样例宪法） | 【已核验】目录实存；「#76~#84 全部合并」为 [dispatch.md:517](../docs/dispatch.md#L517) 原文记载 |

## 一个系统先写规格再拆任务

小切片用 issue 就够；**一个系统**（多个模块、跨文件、要并行）先写规格，再拆任务，别让 agent 猜。操作路径：

0. **先定宪法**：复制 `docs/specs/_template/constitution.md` → `docs/specs/<slug>/constitution.md`，五节（项目宪法/不可违反规则/风格约定/安全红线/评审标准）每节至少一条可判定规则。这是流程第 0 环——`ci/plan.mjs` 建单前过宪法门（`ci/constitution-gate.mjs`），缺宪法或缺节直接拒建；宪法要点自动注入每张 issue 正文。
1. 复制模板：`docs/specs/_template/{spec,design,tasks}.md` + `contracts/README.md` → `docs/specs/<slug>/`。
2. 填 `tasks.md` 表格（任务 / 说明 / 依赖 / 验收命令）；验收命令必须自己打印 `VERDICT: PASS`。
3. 预览：`node ci/plan.mjs <slug> --graph`（依赖分层 + mermaid）；`node ci/plan.mjs <slug> --dry`（会建哪些单）。
4. 真建：`node ci/plan.mjs <slug> --create` → 每个任务一张 issue，**依赖变成 `dep-on:T1` 标签**。
5. 调度器只在前置 issue 关闭后开工（日志 `[dep] #N 在等 T1 关闭，本轮跳过`）。
6. 跨切片验收：`docs/specs/<slug>/integration.md` 里写 bash 代码块，`bash scripts/integration.sh <slug>` 逐块执行。

## 引用行号核对

任务给定引用 `dispatch.md:506-517` —— **与磁盘内容一致，无偏差**：
- `docs/dispatch.md:506` = `## 设计院层：规格 → 任务分解 → 建单（2026-10-27）`【已核验】
- `docs/dispatch.md:517` = 现成样例行（`docs/specs/ledger/`，#76~#84 全部合并）【已核验】
