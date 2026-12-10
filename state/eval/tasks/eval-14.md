# eval-14 · 端到端生命周期回归：spec→integration→验收机制（ledger 切片）
- id: eval-14
- 目标: `bash scripts/integration.sh ledger`——端到端生命周期回归：跑 docs/specs/ledger/integration.md 里全部 bash 块（纯函数契约：addEntry/summarize 收入支出余额；命令行端到端 T1+T2a+T2b）。这是仓库「spec→integration→验收」端到端机制的现成切片：scripts/integration.sh、docs/specs/ledger/integration.md 或 src/ledger.js 任何改动后本任务必须仍输出 VERDICT: PASS 且退出码 0。端到端链路（spec 断言→脚本执行→verdict 裁决）任何一环断裂本任务即红。
- 验收命令: `bash scripts/integration.sh ledger`
- 约束: 只跑 ledger 切片的集成验收，不跑全量门禁（全量由 verify.sh/eval-04 覆盖，不重复）。
- 红线: 禁把 integration.md 的断言改弱（如删 CLI 端到端块只留纯函数）；禁让 integration.sh 吞掉块内退出码（VERDICT: FAIL 必须传播成非零退出）。
