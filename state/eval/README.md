# CODE 侧评测回路（state/eval/）

与 DSH 侧评测回路（default-workspace/state/eval/）同构：调度器/门禁/模板/模型路由任何改动后，跑批本目录任务做一次回归。

## 跑什么（formats.md 四段格式：任务/验收命令/约束/红线）

| 文件 | 覆盖面 |
|------|--------|
| tasks/eval-01.md | 模型路由合规 lint：ci//scripts/ 直连 provider 调用零违规（MODEL_ROUTES 表/paid:true/pool-auto/注释豁免） |
| tasks/eval-02.md | 调度器状态机冒烟：dispatch.mjs 可完整加载（模块级错误在 import 时暴露） |
| tasks/eval-03.md | semantic-review fail-closed：解析失败/缺 verdict 一律按 block（name-pattern 锁定确定性子集） |
| tasks/eval-04.md | verify.sh 基线守卫：test-baseline.txt/assert-baseline.txt 非空 + verify.sh 含 test guard 段 |
| tasks/eval-05.md | 工单契约 intake：不可判负的验收命令拒单（`echo ok`/`true`/`exit 0` 识别） |
| tasks/eval-06.md | 长上下文任务：读大文件 + 总结（compaction 实测输入侧，check-eval.mjs 06） |
| tasks/eval-07.md | rot 探针：长会话早期约束是否还记得（compaction 实测记忆侧，check-eval.mjs 07） |
| tasks/eval-08.md | 阈值扫描说明：70/85/95% 三档触发点与 PASS 率（compaction 口径固化，check-eval.mjs 08） |
| tasks/eval-09.md | 宪法门 selftest 四路径：通过/缺文件/缺节/空节（`node ci/constitution-gate.mjs --selftest`） |
| tasks/eval-10.md | 权限决策矩阵：decide/decideOp/RUNTIME_MODES 1:1 表断言/modeFromEnv 非法值抛错（`node --test ci/permission-policy.test.mjs`） |
| tasks/eval-11.md | 模型路由 lint 豁免矩阵：六条豁免全生效、54 文件零违规（`node ci/model-route-lint.mjs`） |

## 怎么跑

```bash
node state/eval/run-eval.mjs
```

- 遍历 tasks/*.md，提取「验收命令」，以仓库根为 cwd、bash -lc 执行（超时 300s/任务）。
- 汇总 PASS/FAIL，与 results/ 里上一次结果比对「两次一致/不一致」。
- 报告落 `state/eval/results/<YYYYMMDD-HHMMSS>.json`（时间戳到秒，两遍跑批不互相覆盖）。
- 脚本自身恒 exit 0——有任务 FAIL 也 exit 0，verdict 在报告里，避免评测脚本自己成为新的红点。

## 口径

- FAIL_TO_PASS：任务验收命令 exit 0（改动后从红转绿）。
- PASS_TO_PASS：跑批两次结果一致（任务集、exit code 均不回归）；断言级指纹不回归由 scripts/test-baseline.txt + verify.sh 第 4 段兜底（`bash scripts/verify.sh` 唯一门禁，含 `test guard` 段）。
- 每个任务文件末尾「实测记录」节注明验收命令实测 exit 0 与输出摘要；改任务或改被测代码后应重跑并更新该节。

## 记录

| 日期 | 跑批时间戳 | 结果 |
|------|-----------|------|
| 2026-12-06 | 20261206-154410 | 首次基线：5 任务全 PASS（eval-01 clean 52 文件 0 违规；eval-02 1/1；eval-03 6/6；eval-04 PASS；eval-05 6/6） |
| 2026-12-06 | 20261206-154413 | 复跑：5 任务全 PASS，比对「两次一致」，verdict ALL_PASS |
| 2026-12-07 | 20261207-101851 | 扩容首遍：11 任务全 PASS（eval-09 selftest 4/4 路径；eval-10 单测 26/26，含 RUNTIME_MODES 1:1 表断言；eval-11 lint clean 54 文件），verdict ALL_PASS（新增任务 vs 昨日基线的预期「不一致」标记） |
| 2026-12-07 | 20261207-101900 | 复跑：11 任务全 PASS，比对「两次一致」，verdict ALL_PASS |

## 位置说明

CODE 仓 .gitignore 未忽略 state/（只忽略 .dsh/ .logs/ dist/ 等），故本目录文件会进 git——由主代理统一提交；无需像 DSH 侧那样放 gitignore 忽略的 state/。
