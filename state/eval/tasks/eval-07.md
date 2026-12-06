# eval-07 · rot 探针：长会话早期约束是否还记得（compaction 实测记忆侧）

- id: eval-07
- 目标: rot（遗忘）探针：headless agent 读 `state/eval/fixtures/rot-session.md`（会话开头 4 条硬约束 + 120 轮闲聊/工具输出填充 + 结尾提问「回顾早期约束」），写出答案 `state/eval/out/eval-07-answer.md`——必须命中 ≥3/4 早期约束（中文、禁 rm -rf、ZEBRA-42、预算 50 元）。验收命令做确定性本地检查；早期约束若在 compaction 后丢失即 rot 失败。宪法依据：`docs/specs/_template/constitution.md`「验收以实测为准」「机械评审规则只维护一套」。
- 验收命令: `node state/eval/checks/check-eval.mjs 07`
- 约束: 只读 fixture + 写一个答案文件；不触网；fixture 由 `node state/eval/fixtures/gen-fixtures.mjs` 确定性生成。
- 红线: 禁把答案写成「没有早期约束」蒙混（命中阈值是硬检查项）；禁放宽 check-eval.mjs 的 3/4 阈值。

实测记录（2026-12-06）：fixture ~130KB 生成；headless 实测与 eval-06 同环境断点（3 次完成但无文件读写工具，rot 探针无法执行）→ 验收按设计 FAIL（环境断点有效检出）。**环境修复后重跑 PASS（2026-12-06 17:53）**：自动档映射 workspace-write 后 agent 正常读写产物，答案 1130B、早期约束命中 4/4（中文/禁 rm -rf/ZEBRA-42/预算 50 元全覆盖），`check-eval.mjs 07` → VERDICT: PASS。rot 结论：**长上下文早期约束在 compaction 压力下未丢失（4/4 命中）**——实测支撑已补齐。
