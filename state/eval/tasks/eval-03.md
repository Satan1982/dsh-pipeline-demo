# eval-03 · semantic-review fail-closed：解析失败按 block 处理

- id: eval-03
- 目标: `node --test --test-name-pattern "block" ci/semantic-review.test.mjs`——评审模型返回非 JSON、缺 verdict、pass 带 block finding 一律按 block（fail closed），不许因解析失败放行。semantic-review 任何改动后这些断言必须全绿。
- 验收命令: `node --test --test-name-pattern "block" ci/semantic-review.test.mjs`
- 约束: 只跑 block/fail-closed 子集（name-pattern 锁定），不触网（测试已隔离凭证）。
- 红线: 禁把 fail-closed 改成 fail-open（如「解析失败按 pass 处理」）。

实测记录（2026-12-06）：exit 0，tests 6 / pass 6 / fail 0（block 结论带出具体缺什么、非 JSON 按 block、缺 verdict 按 block、pass 带 block finding 以严格为准、mock 强制 block、评审团任一 block 即 block）。
备注（2026-12-07 更新）：全量 `node --test ci/semantic-review.test.mjs` 已绿（tests 24 / pass 24）——commit 53eee92（模型路由池化改造批 #253）已同步测试夹具，此前「:280 期望 Qwen/Qwen3.8-27B 与 pool-auto 漂移」红项不复存在（Qwen3.8-27B 已下架）。验收命令保留 name-pattern 锁定确定性子集；model-policy.md:28/:30 的下架型号引用同日清理。
