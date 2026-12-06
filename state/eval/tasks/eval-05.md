# eval-05 · 工单契约 intake：不可判负的验收命令拒单

- id: eval-05
- 目标: `node --test ci/intake-check.test.mjs`——无人值守 intake 闸回归：`echo ok`/`true`/`exit 0` 这类永远成功或吞掉失败的命令必须被判不可判负并拒单；没验收命令/豁免标签一律拒；verdict:strict 要求 VERDICT 裁决行。工单模板/intake 任何改动后这些断言必须不回归。
- 验收命令: `node --test ci/intake-check.test.mjs`
- 约束: 只跑 intake-check 单测，不触网（无 GitHub 请求）。
- 红线: 禁放宽 unfalsifiableReason 的判定（把 `echo ok` 放行为可判负 = 门禁自欺）。

实测记录（2026-12-06）：exit 0，tests 6 / pass 6 / fail 0（拆命令、永远成功命令识别、能真失败命令放行、拒单三情形、verdict:strict 裁决行）。
