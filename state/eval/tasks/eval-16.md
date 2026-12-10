# eval-16 · 并发调度回归：dispatch 锁策略（心跳持有判定）
- id: eval-16
- 目标: `node --test ci/lock-policy.test.mjs`——并发调度（dispatch 锁机制）回归：心跳持有判定（serve 心跳停 2 分钟仍算持有）、陈旧上限 staleLimitMs（DEFAULT_BEAT_STALE_MS 40 分钟、最小 1 分钟边界）、modeOf 决策、lockHeld/lockPayload 载荷校验（8 例）。lock-policy.mjs 的心跳/陈旧/决策逻辑任何改动后这些断言必须不回归；本任务是多 worker 并发下「锁不误判失主、不误判持有」的机制守卫。
- 验收命令: `node --test ci/lock-policy.test.mjs`
- 约束: 只跑单测（纯函数 import，不触网、不碰真实锁文件）；不改 lock-policy.mjs 的心跳判定与陈旧阈值。
- 红线: 禁放宽陈旧判定（心跳停太久必须判失锁，staleLimitMs 不得被调大让僵尸锁永远有效）；禁让 lockHeld 对坏载荷返回 true（fail-closed 不得反转）。
