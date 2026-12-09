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

## ⑤ 模式 3 · 隔离 worktree + 进程内互斥——并行写安全（CODE 侧补条目，2026-12-07）

【已核验】`docs/dispatch.md:139-143`（并发与互斥）＋ `ci/worktree-audit.mjs:10-35`（纯函数巡检）＋ `ci/worktree-audit.test.mjs`（本仓实存单测）＋ `ci/permission-policy.test.mjs:21-24`（表断言样例）

- **场景**：`DSH_CONCURRENCY`（默认 2）下多 issue 并行写同一仓库；两进程同时干同一批 worktree 会表现为「agent 未产生任何改动」的假故障。
- **做法**：每 issue 独立 worktree `<工作盘>/.worktrees/issue-<N>` + 独立分支 `agent/issue-<N>`；`.git/worktrees` 本身不是并发安全的，`setupWorktree()` 与 worktree 删除都走进程内 `locked()` 互斥（`dispatch.md:142-143`）；启动时对残留工作树巡检（`ci/worktree-audit.mjs` 纯函数 `parseWorktreeDirs`/`auditWorktrees`/`formatAudit`，只报不删——`git worktree remove` 会连未提交改动一起丢，删必须人点头）。
- **CODE 侧补记（对应 DSH 侧模式 3 更正注记）**：DSH 侧更正为「仓内无 `worktree-audit.test.mjs`」；CODE 仓实存 `ci/worktree-audit.test.mjs` 与 `ci/permission-policy.test.mjs`（213 行）等 `ci/*.test.mjs`——「纯函数 + 单测」口径在 CODE 侧成立，引用单测以本仓实存文件为准。
- **违反即拒**：绕过 `locked()` 互斥并行建 worktree（元数据竞争）；巡检转自动删除（丢未提交改动）。

## ⑥ 模式 6 · 免费池挂起不烧钱 + 自动恢复——重投上限/恢复判据/开关区分（CODE 侧补条目，2026-12-07）

【已核验】`docs/dispatch.md:536-548`（挂起判定与处置）＋ `docs/dispatch.md:550-567`（自动恢复口径表）＋ `ci/blocked-recovery.test.mjs`（9 个单测，口径见 `dispatch.md:556`）

- **场景**：免费池额度耗尽（`insufficient balance`）或连续 2 次 0 token；无人值守时池子半夜恢复了，单子还躺在 `agent:blocked` 里。
- **做法**：默认**不切付费**：判定走纯函数 `ci/pool-block.mjs` `freePoolDecision()`（文本命中 QUOTA/insufficient balance/余额不足/无可用模型，或 `zeroTries >= 2`，`dispatch.md:542`）→ 摘 ready/working、打 `agent:blocked`、留痕三处（dispatch.log 一行 + 指纹入 `docs/failures.jsonl` + `.logs/blocked-state.json`，`dispatch.md:546`）。自动恢复层：判据 = `fm.py stats` 里**至少一个 `ok` 模型**（`stale`/`degraded`/`unknown`/`down` 都不算，宁可多等一轮不白跑，`dispatch.md:558`）；退避 5/10/20/40/60 分钟后每小时；一轮多张单只跑一次探活（`DSH_BLOCKED_PROBE_TTL_MS` 默认 60 秒，`dispatch.md:559`）；重投上限 `DSH_BLOCKED_MAX_REQUEUE` 默认 3 次，用完打 `agent:blocked:manual` + 评论「怎么接手」停手（`dispatch.md:561`）；`requeues` 计数跨次继承，防「池子抖→重投→立刻又挂」死循环（`dispatch.md:562`）。
- **开关区分（三个开关各管各的，不可混用）**：`DSH_FREE_POOL_BLOCK=0` = 退回自动切付费（会花钱，慎重）；`DSH_BLOCKED_AUTO_REQUEUE=0` = 回到只挂起等人工；`DSH_BLOCKED_MAX_REQUEUE` = 自动重投次数上限。
- **判据与动作分开**：纯函数 + 单测在 `ci/blocked-recovery.test.mjs`（9 个），网络动作只在 `dispatch.mjs` 的 `recoverBlocked()`（`dispatch.md:556`）。

## ⑦ 模式 7 · 型号快照/缓存口径——取真值看常量与覆盖，不照抄型号（CODE 侧补条目，2026-12-07）

【已核验】`ci/semantic-review.mjs:292-300`（缓存 TTL）＋ `ci/semantic-review.mjs:322-330`（面板覆盖）＋ `ci/semantic-review.mjs:402-405`（免费档覆盖）＋ `ci/semantic-review.mjs:435`（调用点）

- **场景**：免费池状态会变（模型下架、额度用尽）；常驻进程若拿启动那一刻的快照发请求，选中的模型早已不可用。
- **做法**：① 免费池 health 快照缓存必须带 TTL——`STATS_TTL_MS` 默认 10 分钟，`statsExpired()` 纯函数可测（`semantic-review.mjs:292-296`；2026-10-27 实测常驻进程跑了一整天、缓存还是启动那一刻的）；② 型号一律「常量 + 环境变量覆盖」：`FREE_REVIEW_MODEL = process.env.DSH_REVIEW_FREE_MODEL || 'pool-advanced'`（2026-12-06 从已下架 Xing4.0-29B 改走免费池 pool-auto，`semantic-review.mjs:402-405`）；付费面板成员 `DSH_REVIEW_MODELS` 覆盖（`semantic-review.mjs:322-327`）；不写死模型名，按免费池当前健康快照选强模型。
- **教训（对应 DSH 侧模式 7 更正注记）**：文档与模式库里写的型号是**快照**——取真值看常量与覆盖（`DSH_REVIEW_FREE_MODEL` / `DSH_REVIEW_MODELS`），不要照抄；缓存不刷新 = 拿着过期型号发请求。

## ⑧ 单测同 PR 模式（判据改动必带测试）

【已核验】`ci/permission-policy.test.mjs`（26 例：decide/decideOp/RUNTIME_MODES 1:1 表断言/modeFromEnv 非法值抛错）、`ci/constitution-gate.test.mjs`（6 例：五节齐全/缺文件/缺节/空节/parseSections/模板与门同源）、`ci/model-route-lint.test.mjs`（11 例 26 断言：六条豁免矩阵）

- **仓库规则**：改判据必须同 PR 修测试（`ci/headless-defaults.test.mjs` 旧契约更新时带原因注释即此口径）。
- **表断言钉死值**：RUNTIME_MODES 三档 1:1（auto→workspace-write / ask→read-only / never→read-only）逐键逐值 deepEqual——只查键集会放过「键对值错」的漂移（2026-12-07 补上值断言）。
- **fail-closed 单测**：非法档（workspace-write/danger-full-access/read-only/bogus/auto;never）全部抛错且报错含原值，不静默回退。

## 模式 8 · merge:auto 不自动合并——评审降级/缺失即跳过 + v3 已默认关闭（CODE 侧补条目，2026-12-09）

【已核验】`ci/merge-policy.mjs:11-64`（六门判据纯函数 + `AUTO_MERGE_ENABLED`）＋ `ci/dispatch.mjs:2667-2729`（merge:auto 出口调用点）＋ `ci/dispatch.mjs:1873-1874`（needs-human 机器标记）＋ `ci/semantic-review.mjs:388-389`（panel-partial/needsHuman 产生点）＋ `ci/merge-policy.test.mjs`（8 例单测，`node --test` exit 0）

- **场景**：低风险工单不想人工盯合并；高价值动作（打 tag/发版）永远人工。CI 绿且 `mergeable_state=clean` 时调度器本可自己 squash 合并、关单——这是唯一一条「无人值守跑到底」的路径（`dispatch.mjs:2667-2668` 注释），但前置有一串门，任何一门不过就停手等人。
- **做法（判据逐门转写自 `decideAutoMerge()`，`ci/merge-policy.mjs:36-64`；源码注释自述「四条件 + 仓库白名单」，:35）**：
  1. **总开关（第一门）**：`enabled` 缺省 = `AUTO_MERGE_ENABLED = false`（`merge-policy.mjs:16-18`）——v3 P0（`docs/89 §二.1`）**默认关闭 merge:auto**，合并出口改为 `merge:verified` 标签 + 人点合并；旧判据只在测试里显式 `enabled:true` 才可达（`merge-policy.test.mjs:24-34` 断言默认态 code=`auto-merge-disabled`）。默认态下任何仓库/标签/CI 绿都不放行。
  2. **仓库白名单（第二门）**：`repo` 必须在白名单内（`merge-policy.mjs:48-50`）；白名单只从环境变量 `DSH_AUTO_MERGE_REPOS` 来（`ENV_KEY`，`merge-policy.mjs:11`；调度器启动时解析进 `AUTO_MERGE_ALLOWLIST`，`dispatch.mjs:71,84`），逗号分隔、大小写不敏感（`parseAllowlist` `merge-policy.mjs:21-28`）；缺省 = 试点仓 `Satan1982/dsh-pipeline-demo`（`PILOT_REPO` :14，node 实测 `parseAllowlist(undefined)`=`["satan1982/dsh-pipeline-demo"]`），显式空串 = 全禁（fail-closed，实测 `parseAllowlist("")`=`[]`）。**不从仓库内文件读**——agent 能在 worktree 里写文件，读仓库内配置等于让它自己发权限（`dispatch.mjs:2674` 注释）。
  3. **`merge:auto` 标签（第三门）**：issue labels 必须含 `merge:auto`（`merge-policy.mjs:51-53`）——人主动打的**逐单授权**，不是全局开关（`docs/dispatch.md:465`）。
  4. **评审未降级（第四门）**：PR body 不得含 `<!-- semantic:needs-human -->`（`merge-policy.mjs:54-56`）。评审降级（面板跑到但不够 `minValid` 家 → `panel-partial` + `needsHuman`，产生点 `semantic-review.mjs:389`）或整层缺失（`verdict:'missing'`，`semantic-review.mjs:367-378`）时，**即使打了 `merge:auto` 也不自动合并**；机器标记由 PR body 注入（`dispatch.mjs:1873-1874`），不依赖人记得看正文（④ 节 `:42` 半句即此条的浓缩版）。
  5. **CI 绿（第五门）**：`ciConclusion === 'success'`（`merge-policy.mjs:57-59`）。
  6. **可合并（第六门）**：`mergeState === 'clean'`（`merge-policy.mjs:60-62`）；`behind` 时 ruleset 要求分支最新，先补一次 rebase（`dispatch.mjs:2697-2703`）。
  - 六门全过 → squash 合并 + 关单：PUT merge（squash）→ Gitee 镜像（失败只记日志）→ 评论 → 删分支 → 关 issue（`dispatch.mjs:2707-2728`）。任一门不过按 code 分流：`repo-not-allowed`/`no-label` 停手等人（`dispatch.mjs:2684-2691`）；`review-degraded` 停手并发 `review-degraded` 事件留痕（`dispatch.mjs:2692-2696`，事件表 `docs/dispatch.md:592`）；其余按 `decision.why` 记日志本轮不合并（`dispatch.mjs:2704-2705`）。
- **风险**：① 把 merge:auto 写成「默认开启」即引入错误判据——v3 P0 已默认关闭（`AUTO_MERGE_ENABLED=false`，node 实测确认）；② 照抄 DSH 侧更正注记旧行号（`dispatch.md:322-323`、`ci/dispatch.mjs:2119-2122`）会引用漂移——本条目行号全部以现仓直读为准；③ 标签不能替代评审：评审降级时 merge:auto 照样被跳过（`docs/dispatch.md:337-339`「标签不能替代评审，自动合并更不能」）。

## ⑨ 重投上限与恢复判据模式（执行期失败，与 ⑥ 的挂起语义分开）

【已核验】`docs/dispatch.md:116-125`（失败重试节：上限 3 次 `DSH_MAX_ATTEMPTS`、错误栈回灌、摘标签）

- **上限硬编码在调度器**：执行期失败自动重试 ≤3 次，每次把完整失败原因回灌 prompt 的「上次失败原因」段要求针对性修复；3 次都失败 → 摘 `agent:ready`、打 `agent:failed`——重投不是无限循环，是有预算的循环。
- **恢复判据 = 显式开关**：`DSH_DEBUG_FAIL_ATTEMPTS=3` 强制前 3 次失败做实测（2026-10-24 实测记录在节内）；恢复靠重新打回标签，不靠隐式状态。
- **needs-info 异步问答**（`docs/dispatch.md:85-115`）：拒单后不丢任务，问答补齐再回队——「缺信息」与「失败」是两种重投语义，判据分开。

## ⑩ 型号快照与计量口径模式（与 ⑦ 的缓存 TTL 互补）

【已核验】`ci/semantic-review.mjs:23`（MODEL_ROUTES 表）、`ci/semantic-review.mjs:45`（DEFAULT_ENDPOINT 兜底）、usage.jsonl 实测口径（issue 251 序列 32,812→93,514→69,665）

- **路由表显式声明**：MODEL_ROUTES 每型号带 endpoint+cred+paid 三元组，未命中表回落 DEFAULT_ENDPOINT（paid:true 兜底）——评审面板的型号选择在代码里可审计，不藏在环境变量。
- **计量口径 = usage.jsonl 的 inputTokens**：回落事件（93K→69K）即 compaction 迹象；口径修正（1M→256K，2026-12-06）后阈值扫描三档（70/85/95%）才有意义——声明口径与实际窗口不一致时，所有基于声明的阈值计算都是错的。
- **快照留痕**：每次模型切换 commit（d008045/58f726d/66a1ce4 等）同步进本库 ① 节，故障现象→根因→修复动作→commit hash 四要素，模式库与 git log 可对齐核对。

## 引用核对

- `ci/dispatch.mjs:440-444` = notifyEvent 内 writeAlert 调用（注释 440-442 + try 443 + 调用 444）【已核验】
- `ci/dispatch.mjs:1302-1306` = model:free 首跑强档注释 + freeOnly/forceStrong/useStrong【已核验】
- `ci/semantic-review.mjs:365-372` = missing→ok:false 分支【已核验】
- `ci/semantic-review.mjs:420-451` = reviewWithPanel 付费切换 + paidUsed/escalatedFrom【已核验】
- `ci/event.mjs:44-50` = writeAlert 原子写【已核验】
- 11 个 commit hash 全部【已核验】`git log` 实见（633f32e/deea8f0/d08258f/6792227/c89ca45/98e8832/246cc14/8a9cb2a/d008045/58f726d/66a1ce4）
- `docs/dispatch.md:139-143` = DSH_CONCURRENCY 默认 2 + 独立 worktree/分支 + `locked()` 互斥【已核验】
- `ci/worktree-audit.mjs:10-35` = parseWorktreeDirs/auditWorktrees/formatAudit 纯函数（只报不删）【已核验】
- `ci/worktree-audit.test.mjs` = 本仓实存单测（ci/ 目录 glob 列出）【已核验】
- `ci/permission-policy.test.mjs:21-24` = PERMISSION_MODES 三档表断言【已核验】
- `docs/dispatch.md:536-548` = 免费池挂起判定（freePoolDecision）/处置/人工放行/`DSH_FREE_POOL_BLOCK=0`【已核验】
- `docs/dispatch.md:550-567` = 自动恢复口径表（判据=fm.py stats 至少一个 ok/退避/探活缓存 60s/`DSH_BLOCKED_MAX_REQUEUE`=3/`DSH_BLOCKED_AUTO_REQUEUE=0`/计数跨次继承）【已核验】
- `ci/semantic-review.mjs:292-300` = STATS_TTL_MS 默认 10 分钟 + statsExpired 纯函数【已核验】
- `ci/semantic-review.mjs:322-330` = panelModels：`DSH_REVIEW_MODELS` 覆盖 + 按健康快照选免费强模型【已核验】
- `ci/semantic-review.mjs:402-405` = FREE_REVIEW_MODEL：`DSH_REVIEW_FREE_MODEL` 覆盖，默认 pool-advanced【已核验】
- `ci/semantic-review.mjs:435` = freeModel 调用点（`options.freeModel ?? FREE_REVIEW_MODEL`）【已核验】
- `ci/permission-policy.test.mjs` 26 例 = decide/decideOp/RUNTIME_MODES 1:1/modeFromEnv【已核验】（⑧ 模式证据）
- `ci/merge-policy.mjs:11-64` = ENV_KEY/PILOT_REPO/parseAllowlist/autoMergeAllowed/decideAutoMerge 六门【已核验】
- `ci/merge-policy.mjs:16-18` = v3 P0 注释 + `AUTO_MERGE_ENABLED = false`【已核验】（node 实测 import 值 false）
- `ci/dispatch.mjs:71,84` = merge-policy 导入 + AUTO_MERGE_ALLOWLIST 启动解析【已核验】
- `ci/dispatch.mjs:1873-1874` = PR body `<!-- semantic:needs-human -->` 注入（needsHuman || verdict==='missing'）【已核验】
- `ci/dispatch.mjs:2667-2729` = CI 绿出口：decideAutoMerge 调用 + 失败分流 + squash 合并/镜像/评论/删分支/关单【已核验】
- `ci/dispatch.mjs:2692-2696` = review-degraded 停手 + notifyEvent 留痕【已核验】
- `ci/semantic-review.mjs:388-389` = panel-partial/needsHuman 产生点（ran.length < minValid）【已核验】
- `ci/merge-policy.test.mjs` = 8 例单测（默认关闭/白名单/空串全禁/缺标签/降级/CI/behind/全过 ok），`node --test` exit 0【已核验】
- `docs/dispatch.md:337-339` = 面板 partial → needs-human 标记 → 跳过 merge:auto + review-degraded 事件【已核验】
