# compaction 阈值扫描报告（70/85/95% 三档 · 2026-12-06）

> 方案 C 实测产物。观测源：`.logs/usage.jsonl`（216 attempts / 79 issues，仓内免费池路由历史）+ 本轮 eval-06/07 新实验。
> 口径：patch 声明窗口已修正为 262144（256K，原 1048576 声明漂移见 `ci/dispatch.mjs` writeStrongPatch 注释）。
> 宪法依据：`docs/specs/_template/constitution.md`「验收以实测为准」「引用文件位置带路径与行号」。

## 1. 三档触发点（按实际 256K 窗口）

| 档位 | 触发点（tokens） | 对 256K 的余量 | 一步增量内不溢出的覆盖度* |
| --- | --- | --- | --- |
| 70% | ≈183501 | 78643 | 24/36 = 67% |
| 85% | ≈222822 | 39322 | 17/36 = 47% |
| 95% | ≈249037 | 13107 | 11/36 = 31% |

\* 覆盖度 = usage.jsonl 同 issue 相邻 attempt 的 inputTokens 正增量（n=36）≤ 该档余量的比例：p50 增量 55,893、47% 的增量 ≥60K（`node -e` 实测，2026-12-06）。

## 2. 观测数据（usage.jsonl 既有观测）

- issue 251（方案 C 锚点，Qwen 免费档）attempt 序列：32,812 → 93,514 → 69,665（`at` 08:06/08:11/08:24Z）。93K→69K 的回落是 compaction/恢复迹象——真实压力点远低于旧 patch 声明的 1M（80%×1M=819K 永不触发，请求直接撞真实窗口上限再被动回落）。
- 全量 79 issues 中 33 个 compaction 回落事件（同 issue 内 inputTokens 较前次回落 >20%）：峰值 ≥70% 触发点的 10 个、≥85% 的 8 个、≥95% 的 6 个。
- 失败面：`docs/failures.jsonl` 38 个失败 issue；峰值超各档触发点的 issue 里 PASS 各仅 1 个（11%/13%/14%）——但这些高 token issue 多为旧 1M 声明时代强模型任务（峰值 1.92M 等），失败主因不是阈值档位，**不能直接当各档 PASS 率**（口径限制，标【推断】）。
- 基线：全部 79 issue PASS 42（53%）。

## 3. 新实验（本轮 eval-06/07，headless 免费池 patch，声明 262144 口径）

- 环境断点：本会话 headless 环境未装配文件读写工具（3 次实测均 exit 0 完成，但 working-directory 服务 pending、sandbox-policy ValidationError，agent 无法读 fixture/写产物），eval-06/07 产物未产出、验收命令按设计 FAIL——这本身是环境断点的有效检出。
- 因此本轮新实验只验证了**口径链路**（patch 声明 262144 被 harness 加载、模型经免费池路由、usage 计量正常），未产出长上下文/rot 的 token 序列；eval-06/07 的 inputTokens 序列待环境装配文件工具后补跑。下文阈值结论以 usage.jsonl 既有观测为主（§2），新实验补强为辅。

## 4. PASS 率与推荐档

| 档位 | 提前触发事件数 | 溢出安全（余量 vs p50 增量 56K） | compaction 频率代价 | 判定 |
| --- | --- | --- | --- | --- |
| 70% | 10 | 余量 79K > p50 增量，最稳 | 最频繁：更多摘要请求 + rot 暴露面最大 | 保守备选 |
| 85% | 8 | 余量 39K < p50 增量，靠 harness 步内压力检查+溢出恢复兜底 | 适中；最接近 harness 默认 0.8 | **推荐** |
| 95% | 6 | 余量仅 13K，常规增长即溢出 | 最省 | 不推荐（256K 档） |

**推荐档：85%（thresholdRatio 0.85）**。依据：① 最接近 harness 出厂默认 0.8，行为增量最小；② 余量 39K 配合步内压力检查覆盖典型增长，单发超大工具输出由溢出恢复兜底；③ 70% 档多触发 25%（10 vs 8 事件）换来的额外安全边际，代价是摘要 token 与 rot 暴露面上升（rot 实测本轮受环境断点限制未执行，频繁 compaction 的 rot 风险仍属【推断】）；④ 95% 档余量 13K 无法覆盖 p50 增量，256K 档下不设防。已固化进 patch 模板（`ci/dispatch.mjs` writeStrongPatch：compactionThreshold 85 → thresholdRatio 0.85）。

## 5. 口径限制（推算 vs 实测）

- 三档触发点/覆盖度/回落事件数：usage.jsonl 实测（`node -e` 脚本可复现）。
- 各档「假如采用」的 PASS 率：**推算**——历史失败 issue 的失败主因混杂（verify-clean 复跑、模型错、任务本身难），无法归因于阈值档位；已标【推断】。
- rot 结论：本轮环境断点未执行 rot 探针（headless 无文件读写工具），rot 风险为【推断】；多轮 eval-07 补跑后才能定 rot 结论。
- 已知限制：pool-auto 池内模型窗口不一（Qwen2.5-7B 实为 32K，声明 262144 覆盖不了它）；harness 原生支持按 provider/model 的 `modelPolicies` 覆盖（`dsh-compaction-basic/src/types.ts`），异构窗口的正解是按模型声明，本 patch 的单一 262144 是方案 C 定的公共分母。
