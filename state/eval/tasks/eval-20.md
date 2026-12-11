# eval-20 · 长会话检查点/断点续跑层回归：write→resume 往返 + 原子写 + 死路保留
- id: eval-20
- 目标: `node --test ci/checkpoint.test.mjs`——检查点层核心回归（2026-12-11 交接单「下一步候选 #1」落地）：write→resume 状态往返一致、原子写不留半截文件、死路清单跨检查点保留、非法输入 exit≠0 不落盘。任何改动 ci/checkpoint.mjs 口径后本任务必须仍绿；本任务红了等于「长会话断点续跑层」裸奔。
- 验收命令: `node --test ci/checkpoint.test.mjs`
