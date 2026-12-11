# eval-23 · witness 链分段回归：断档必须 exit 1 且列清单
- id: eval-23
- 目标: `node --test ci/trust/witness-cli.test.mjs`——witness CLI 三子命令回归：verify-segment 链覆盖 base..HEAD → exit 0、断档 → exit 1 且列清单（分段校验，push 前按段验签）、gaps 只报告不拦（exit 0）。本任务是「推送链路按段验签」的机制守卫；红了等于「分段验签裸奔」。
- 验收命令: `node --test ci/trust/witness-cli.test.mjs`
- 红线: 禁让 verify-segment 对断档返回 exit 0（fail-open）；禁让 gaps 变成拦截（只报告口径）。
