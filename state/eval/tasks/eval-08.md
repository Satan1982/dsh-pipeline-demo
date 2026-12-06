# eval-08 · 阈值扫描说明：70/85/95% 三档触发点与 PASS 率（compaction 实测口径固化）

- id: eval-08
- 目标: 阈值扫描报告固化：依据 usage.jsonl 既有观测（issue 251 序列 32K→93K→69K + 全量 216 attempts 的 33 个回落事件）与新实验数据，按实际 256K 窗口扫 70/85/95% 三档——每档触发点（70%≈183K / 85%≈223K / 95%≈249K）、inputTokens+attempt 口径、PASS 率表与推荐档结论，写入 `state/research/compaction-threshold-sweep-20261206.md`。验收命令检查报告五项必备内容。宪法依据：`docs/specs/_template/constitution.md`「引用文件位置带路径与行号」「验收以实测为准」。
- 验收命令: `node state/eval/checks/check-eval.mjs 08`
- 约束: 报告基于 usage.jsonl（`.logs/`，216 行）+ 本轮新实验；不触网；推荐档写入 patch 模板 compactionThreshold 字段（ci/dispatch.mjs writeStrongPatch）。
- 红线: 禁无数据支撑拍档（每档结论须附观测依据）；禁把推算写成实测（推算与实测分标）。

实测记录（2026-12-06）：报告已生成（三档触发点 + PASS 率表 + 推荐 85% 档）；patch 模板已固化 thresholdRatio 0.85；headless 实测 3 次（免费池 patch，声明 262144 口径）均完成但受环境断点限制（无文件读写工具），未产出 eval-06/07 产物——阈值口径以 usage.jsonl 既有观测为主，新实验口径待环境修复后补。
