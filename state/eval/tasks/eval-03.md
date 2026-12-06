# eval-03 · semantic-review fail-closed：解析失败按 block 处理

- id: eval-03
- 目标: `node --test --test-name-pattern "block" ci/semantic-review.test.mjs`——评审模型返回非 JSON、缺 verdict、pass 带 block finding 一律按 block（fail closed），不许因解析失败放行。semantic-review 任何改动后这些断言必须全绿。
- 验收命令: `node --test --test-name-pattern "block" ci/semantic-review.test.mjs`
- 约束: 只跑 block/fail-closed 子集（name-pattern 锁定），不触网（测试已隔离凭证）。
- 红线: 禁把 fail-closed 改成 fail-open（如「解析失败按 pass 处理」）。

实测记录（2026-12-06）：exit 0，tests 6 / pass 6 / fail 0（block 结论带出具体缺什么、非 JSON 按 block、缺 verdict 按 block、pass 带 block finding 以严格为准、mock 强制 block、评审团任一 block 即 block）。
备注：全量 `node --test ci/semantic-review.test.mjs` 当前 exit 1——semantic-review.test.mjs:280 期望 `Qwen/Qwen3.8-27B`，而 commit 66a1ce4 把 FREE_STRONG_MODELS 首项改成了 pool-auto，属 main 上既存红测试（改源未同步测试），与本评测任务无关，主代理另行处置；故验收命令用 name-pattern 锁定确定性子集。
