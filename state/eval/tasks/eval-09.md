# eval-09 · 宪法门 selftest 四路径回归：通过/缺文件/缺节/空节

- id: eval-09
- 目标: `node ci/constitution-gate.mjs --selftest`——宪法机械评审门自测四路径全绿：五节齐全且每节有规则 → 通过；宪法文件不存在 → 拒；缺「风格约定」一节 → 拒；「评审标准」节有标题没规则 → 拒。constitution-gate.mjs 的判定口径（REQUIRED_SECTIONS 五节标题，:27 冻结；「每节必须有规则条目」判定，:66-73）或五节标题任何改动后必须仍 SELFTEST PASS（4/4 路径）。宪法门是 Spec Kit 第 0 环，改动后由本任务兜底回归。
- 验收命令: `node ci/constitution-gate.mjs --selftest`
- 约束: 只跑 selftest（临时目录造 4 个 spec 实测，纯文件操作不起子进程，受限沙箱可跑）；不改 REQUIRED_SECTIONS 五节标题与「规则条目只认 `-`/`*` 开头行」的判定口径。
- 红线: 禁为让 selftest 变绿而放宽「每节必须有规则条目」判定（空节必须仍拒）；禁删 selftest 的四条路径或把 expectOk 改成恒真。

实测记录（2026-12-07）：exit 0，四路径逐条 ✓（五节齐全且每节有规则 → 通过；宪法文件不存在 → 拒；缺「风格约定」一节 → 拒；「评审标准」节有标题没规则 → 拒），输出「SELFTEST PASS（4/4 路径）」。
