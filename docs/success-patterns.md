# 成功模式库 · dsh-pipeline-demo

> 落盘位置说明：CODE `.gitignore` 未忽略 `state/`，但本仓无 `state/` 目录；沿用 docs/ 与另两份产物同目录。
> 素材：DSH 侧复盘 `state/research/20261206-方案优先修改清单-基于CODE今日实现复盘.md` 第二、三节；行号均直读 CODE 仓核验。
> 每条标【已核验】= 文件:行号/commit 直读复现。

## ① 模型档位实测（故障现象 → 根因 → 修复动作 → commit）

| 档位变迁 | 故障现象 | 根因 | 修复动作 | commit |
|---|---|---|---|---|
| agent 默认 7B → 14B | Qwen2.5-7B 工具调用崩（`MALFORMED_RESPONSE`） | 7B 档工具调用格式不稳 | agent 默认模型升 Qwen2.5-14B | `8a9cb2a`【已核验】git log |
| 免费档 modelscope → OpenRouter free 池 | modelscope 余额不足（`insufficient balance`） | modelscope 免费额度耗尽 | 免费档切 OpenRouter free 池 | `d08258f`【已核验】git log |
| agent 默认 openrouter → siliconflow | openrouter 日配额已尽 | openrouter 免费档日配额耗尽 | agent 默认切 siliconflow Qwen2.5-7B；评审面板同步换实测可用免费档（Qwen2.5-7B@siliconflow + openrouter/free） | `98e8832` + `c89ca45`【已核验】git log |
| 评审免费档 Xing4.0-29B → pool-auto | Xing4.0-29B 下架，评审层曾整体不可用 | 模型下架无预警 | FREE_REVIEW_MODEL 改走免费池 pool-auto（13306 场景路由）；评审面板同步 | `66a1ce4` + `58f726d`【已核验】git log |

教训：免费池 volatile（余额不足/日配额/下架/小档 MALFORMED）→ 模型层不收敛，评测回归无意义；纪律文档（AGENTS.md:66「never hardcode model names」）先行、代码执行点补齐（`d008045` writeStrongPatch 改走 pool-auto）。

## ② model:free 首跑强档（#248 死循环）

【已核验】`ci/dispatch.mjs:1302-1306`（commit `633f32e`）

- **故障现象**：#248 死循环——工单挂 `model:free`，调度器无限挂起。
- **链路**：requeue 重置 attempt → 首跑不给强档 patch → 入口 fail-closed（2s exit=1、0 token）→ 调度器误判「免费池不可用」→ 无限重投。
- **根因**：`model:free` 的免费档本身就是强档 patch（modelscope 免费模型），首跑不给 patch 是入口 fail-closed 与调度器判定的矛盾。
- **修复动作**：`freeOnly` 时首跑也给强档 patch——`useStrong = forceStrong || attempt > 1 || freeOnly`（`ci/dispatch.mjs:1304-1306`）。

## ③ ALERT.md 停机单（人回来看的唯一入口）

【已核验】`ci/dispatch.mjs:440-444`（commit `deea8f0`）；原子写实现 `ci/event.mjs:44-50`

- **落地内容**：常驻调度器 `notifyEvent` 补写 `writeAlert(ALERT_DIR, rec)`——此前停机单只写 events.jsonl，writeAlert 只存在于 event.mjs 的 CLI 路径，常驻调度器从不走 CLI，停机单永远不落盘。
- **实现**：`event.mjs:44-50` 原子写（先写 `.tmp` 再 rename，避免人读到半截）。
- **入口语义**：人回来先看的那页；事件（review-missing / agent:failed / 免费池挂起等）都经 notifyEvent 落盘。

## ④ 评审 fail-closed 模式

【已核验】`ci/semantic-review.mjs:365-372`（missing→ok:false）；`ci/semantic-review.mjs:420-451`（付费切换留痕）

- **全跳过绝不当 pass**：`aggregateReviewers` 里 `!ran.length` → `{ ok: false, verdict: 'missing', ... }`（`semantic-review.mjs:364-374`）——「这层没了」不再等于通过（此前凭证失效一周，语义评审静默消失一周没人知道）。
- **默认 fail-closed**：当次不推送、当失败重试，并发 `review-missing` 事件；显式放行才 `DSH_REVIEW_MISSING=allow`。
- **免费优先 + 付费切换留痕**：`reviewWithPanel`（`semantic-review.mjs:423-453`）免费档给不出裁决（没凭证/4xx/5xx/超时/没按格式回 JSON）才切付费面板，切换三处留痕：`dispatch.log` 一行、issue 评论、PR body 标注；结果带 `paidUsed` / `escalatedFrom` 字段。
- **配套**：面板 < 2 家 → `panel-partial` + `needsHuman`，`merge:auto` 自动合并被跳过（标签不能替代评审）。

## 引用核对

- `ci/dispatch.mjs:440-444` = notifyEvent 内 writeAlert 调用（注释 440-442 + try 443 + 调用 444）【已核验】
- `ci/dispatch.mjs:1302-1306` = model:free 首跑强档注释 + freeOnly/forceStrong/useStrong【已核验】
- `ci/semantic-review.mjs:365-372` = missing→ok:false 分支【已核验】
- `ci/semantic-review.mjs:420-451` = reviewWithPanel 付费切换 + paidUsed/escalatedFrom【已核验】
- `ci/event.mjs:44-50` = writeAlert 原子写【已核验】
- 11 个 commit hash 全部【已核验】`git log` 实见（633f32e/deea8f0/d08258f/6792227/c89ca45/98e8832/246cc14/8a9cb2a/d008045/58f726d/66a1ce4）
