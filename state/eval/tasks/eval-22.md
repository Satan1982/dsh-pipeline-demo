# eval-22 · 权限档矩阵回归：ask/auto/never × lane 不因宽松放行
- id: eval-22
- 目标: `node --test ci/permission-policy.test.mjs`——权限分档矩阵回归（方案 B：lane → 权限档）：三档合法（恰好 ask/auto/never）、docs lane 无风险标记 → auto、standard lane 只带读/lint/test 标记 → auto、high-risk lane → ask、standard lane 带 write 标记 → ask（写操作不因 lane 宽松放行）、git-push/rm-rf 标记 → never（deny 压倒 lane 宽松）、CREDS 读凭据在任何 lane 都 never。permission-policy.mjs 的档位决策任何改动后这些断言必须不回归；红了等于「权限档宽松化/收紧化无人察觉」。
- 验收命令: `node --test ci/permission-policy.test.mjs`
- 红线: 禁把 high-risk 降成 auto；禁让 standard lane 的 write 标记放行；禁让 CREDS 在 docs lane 可读。
