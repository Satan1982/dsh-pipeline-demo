# compaction 阈值扫描报告（脚本化复测 · 70/85/95% 三档 · 20261209）

> P1-3 产物：口径固化于 `state/eval/checks/check-sweep.mjs`，本报告由脚本生成，重跑即刷新（可挂 recurring-tasks-scan 月度复跑）。
> 观测源：`.logs/usage.jsonl`（免费池路由 usage 计量）＋ 与 20261206 一次性报告对照。
> 口径：patch 声明窗口 262144（256K，原 1M 声明漂移见 `ci/dispatch.mjs` writeStrongPatch 注释）；回落事件 = 同 issue 内按时间排序后 inputTokens 较前次回落 >20%。
> 宪法依据：`docs/specs/_template/constitution.md`「验收以实测为准」「引用文件位置带路径与行号」。

## 1. 三档触发点（按实际 256K 窗口）

| 档位 | 触发点（tokens） | 对 256K 的余量 | 正增量 ≤ 余量的覆盖度* |
| --- | --- | --- | --- |
| 70% | ≈183501 | 78643 | 63%（26/41） |
| 85% | ≈222822 | 39322 | 44%（18/41） |
| 95% | ≈249037 | 13107 | 17%（7/41） |

\* 覆盖度 = usage.jsonl 同 issue 相邻 attempt 的 inputTokens 正增量（n=41）≤ 该档余量的比例：p50 增量 54,371（check-sweep.mjs 实测，可复现）。

## 2. 观测数据（脚本重算）

- 观测规模：222 attempts / 80 issues（`usage.jsonl` 全量）。
- compaction 回落事件：29 个（同 issue 内 inputTokens 较前次回落 >20%），涉及 16 个 issue。
- 峰值 ≥70% 触发点（≈183501）的 issue：9 个。
- 峰值 ≥85% 触发点（≈222822）的 issue：8 个。
- 峰值 ≥95% 触发点（≈249037）的 issue：7 个。
- 正增量统计：n=41，p50=54,371。

## 3. 与 20261206 一次性报告对照

- 202606 报告为 ad-hoc `node -e` 现算（脚本未留盘），观测规模 216 attempts / 79 issues；本脚本复算时点观测已增长，数字差异以本报告为准（本报告全部数字可由 `node state/eval/checks/check-sweep.mjs` 重跑复现）。
- 202606 报告 §1 三档触发点（183501 / 222822 / 249037）与本脚本口径一致【已核验：同为 262144 × 70/85/95% 四舍五入】。
- 202606 报告 §2「回落事件 33 个 / 峰值分档 10/8/6」为当时观测下的现算值；本报告为脚本固化口径下的重算值，两者不可直接相减（数据增长 + 口径从未脚本化）。

## 4. PASS 率与推荐档

- PASS 率不可从 usage.jsonl 推导（记录无 outcome 字段）——沿用 202606 报告结论：全部 79 issue PASS 42（53%）【推断】，失败主因混杂（verify-clean 复跑/模型错/任务难度），不能归因于阈值档位。
- 推荐档维持 **85%（thresholdRatio 0.85）**：最接近 harness 出厂默认 0.8；余量 39322 < p50 增量 54371，靠步内压力检查 + 溢出恢复兜底；70% 档多触发（202606 观测 10 vs 8 = +25%）换摘要 token 与 rot 暴露面上升；95% 档余量 13107 无法覆盖常规增长。
- 已固化进 patch 模板（`ci/dispatch.mjs` writeStrongPatch：compactionThreshold 85 → thresholdRatio 0.85）。

## 5. 口径限制（推算 vs 实测）

- 三档触发点/回落事件数/峰值分档/正增量：usage.jsonl 实测（check-sweep.mjs 可复现）【已核验】。
- PASS 率与档位归因：【推断】（失败主因混杂，见 §4）。
- rot 结论：仍为【推断】——长上下文 rot 探针需文件工具环境装配后补跑（见 202606 报告 §3 环境断点）。
- 已知限制：pool-auto 池内模型窗口不一（Qwen2.5-7B 实为 32K，声明 262144 覆盖不了它）；异构窗口正解是按 provider/model 的 modelPolicies 覆盖（dsh-compaction-basic/src/types.ts），本 patch 的单一 262144 是公共分母。
- fail-closed 机制：usage.jsonl 必需字段缺失/类型漂移 → exit 1 报口径漂移，不猜数（本脚本 parseUsage 段）。
