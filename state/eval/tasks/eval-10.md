# eval-10 · 权限决策矩阵回归：decide/decideOp/RUNTIME_MODES/modeFromEnv 全绿

- id: eval-10
- 目标: `node --test ci/permission-policy.test.mjs`——权限分档单测全绿：三档决策（auto/ask/never 各例）、never×凭据互斥（creds-read/secrets-read 任何 lane 都 never，deny 压倒 allow）、未知标记 fail-closed（decide 与 decideOp 双路径）、RUNTIME_MODES 三档 1:1 表断言（auto→workspace-write / ask→read-only / never→read-only，permission-policy.mjs:115）＋ runtimeMode/modeFromEnv 非法值抛错路径（:117-123 / :127-134）。permission-policy.mjs 的 deny/ask/allow 列表或 RUNTIME_MODES 映射任何改动后这些断言必须不回归。
- 验收命令: `node --test ci/permission-policy.test.mjs`
- 约束: 只跑单测（纯函数 import，不触网、不读环境之外的状态）；不改 permission-policy.mjs 的 NEVER_OPS/ASK_OPS/ALLOW_OPS 列表与 RUNTIME_MODES 映射。
- 红线: 禁为让测试变绿而放宽 fail-closed 断言（未知档/未知操作必须仍 ask 或抛错）；禁删 RUNTIME_MODES 表断言或把 1:1 映射改成弱断言（如只查键集不查值）。

实测记录（2026-12-07）：exit 0，tests 26 / pass 26 / fail 0——含 RUNTIME_MODES 三档 1:1 表断言（auto→workspace-write / ask→read-only / never→read-only）、执行层值反向钉死（read-only/workspace-write/danger-full-access 混入即抛）、modeFromEnv 非法值抛错表（workspace-write/danger-full-access/read-only/bogus/123/auto;never）与合法值归一边界（NEVER→never）。
