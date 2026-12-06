# 项目宪法：ledger（记账小工具样例）

> 这是 `docs/specs/_template/constitution.md` 的填好的样例（2026-12-06 补，方案 A）：
> 演示「一个系统先定宪法再拆任务」的第 0 环。向后兼容——既有 spec/design/tasks 正文不动。
> `node ci/constitution-gate.mjs ledger` 校验本文件；`node ci/plan.mjs ledger --dry` 会打印它并把要点注入 issue。

## 项目宪法

- 本样例是零运行时依赖的 Node CLI：只用 `node:` 内置模块（fs/path），数据落 JSON 文件，不做云同步。
- 纯函数（`src/ledger.js` 的 `addEntry`/`summarize`）与 IO（`src/ledger-cli.js`）分层：纯函数可单测，IO 只在 CLI 层碰文件。
- 违反即拒：给样例加一个 npm 运行时依赖——样例的意义就是演示零依赖链路，加依赖等于破坏演示。

## 不可违反规则

- 数据文件路径可用环境变量覆盖，默认 `data/ledger.json`；测试写 `/tmp/ledger-*.json`，不碰真实数据。
- 汇总口径钉死：结余 = 收入 - 支出；查询不存在的月份返回空汇总（收入 0 / 支出 0），不报错。
- 违反即拒：改汇总口径（比如结余 = 收入 + 支出）而不改 spec 的验收场景——验收场景是规格的一部分。

## 风格约定

- 注释中文起步，标识符英文；命令行参数用 `--kebab-case`。
- 每条验收命令必须自己打印 `VERDICT: PASS` / `VERDICT: FAIL <原因>`。
- 违反即拒：验收命令靠「人工看输出觉得对」——没有 VERDICT 行，调度器无法机械裁决。

## 安全红线

- 样例不碰任何凭据：数据文件里只放金额与备注，读入时按文本处理，不 eval、不 require 数据文件。
- 写入用「读-改-写」原子替换（先写临时文件再 rename），避免半截 JSON 留在盘上。
- 违反即拒：让 CLI 直接把用户输入拼进 shell 命令字符串——注入面从记账工具变成命令执行器。

## 评审标准

- 机械评审（`ci/precommit.mjs`）过 + 集成验收 `bash scripts/integration.sh ledger` 打印 `VERDICT: PASS`。
- 改动要说清「还影响谁」：`summarize` 口径变了，CLI 的 `sum` 输出、T3 集成验收都跟着变。
- 违反即拒：只跑 T1 单测就报完成——T3 集成没跑不算端到端。
