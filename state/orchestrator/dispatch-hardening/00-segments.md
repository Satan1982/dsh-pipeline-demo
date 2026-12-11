# 段台账 · dispatch-hardening（issue #268 实跑 + #269 修复 · 2026-12-11）

> 来源：#268（eval 结果报告自动清理）无人值守实跑暴露调度器基础设施断点；agent 产出 salvage 落地后，修 #269（三处）。

## 段清单

| 段 | 内容 | acceptance（预注册） | 回滚点 | 预算 |
|---|---|---|---|---|
| seg-1 | #269 代理失败兜底 + bash 解析链 | `node --check ci/dispatch.mjs` exit 0；`node --test ci/dispatch-load.test.mjs` exit 0 | git checkout -- ci/dispatch.mjs | 自做 | 11:50/11:56 两笔提交，推 GitHub 16f4100 |
| seg-2 | #268 salvage 落地 | `bash scripts/verify.sh` VERDICT PASS；`gh issue view 268 --json state` = CLOSED | land 前 git reset | 自做 | 13:05 完成：commit 16f4100 推 GitHub＋Gitee；#268 CLOSED 带证据评论 |
| seg-3 | #269 候选树完整性校验 | `node --test ci/gate-snapshot.test.mjs` exit 0 | 同上 | 自做 | 13:15 完成：assertCandidateTreeComplete（缺文件 fail-closed 点名），pass 12/0，随 370e1b4 落地 |
| seg-4 | #269 门禁 env 清洗 | `POOL_TOKEN=fake node --test ci/semantic-review.test.mjs` exit 0 | 同上 | 自做 | 13:15 完成：land.sh sanitize_gate_env + 测试自身剥 POOL_TOKEN，fail 0，随 370e1b4 落地 |
| seg-5 | #269 dispatch 互斥 | `node --test ci/dispatch-load.test.mjs` exit 0 | 同上 | 自做 | 13:15 完成：按单分片锁 dispatch.lock.issue-<N>，pass 2/0，随 370e1b4 落地 |

## 实跑教训（#268 三次 attempt 全挂基础设施，agent 代码本身 attempt-2 门禁全绿 608 tests）

- headless 凭据链：POOL_TOKEN 只在 HKCU\Environment（注册表 User 级），进程环境没有——手动 export 后 headless-task.sh 13.6s exit=0 成功；MODELSCOPE_API_TOKEN 在 ~/.dsh/.credentials.yaml
- bash 解析链只认 profile 的 @dsh-ops/bash-win32-x64（该包不存在）→ spawn 秒退 exit=-1；加 Git for Windows 兜底（C:/Program Files/Git/bin/bash.exe）
- S4_ON 默认开（DSH_S4_AGENT 未设 ≠ 0）→ runHeadless 走 runAsAgent 秒退；DSH_S4_AGENT=0 才走 bash spawn
- 并发 dispatch 互卡死：j/k/m 三实例同时 nohup，attempt 日志互相冻结 20 分钟——根因是 FORCE_ISSUE 不写锁（seg-5 修：按单分片锁）
- 候选树不完整照样跑门禁：cand-qcSKsi 缺 ci/metrics.mjs → verify.sh lint MODULE_NOT_FOUND，detail 难归因（seg-3 修：完整性校验）
- **门禁 spawn env 继承调用方凭据**：export POOL_TOKEN 后 land.sh 门禁 semantic-review 两测试假红（'block' !== 'skipped'）——凭据只给 headless 用，不给门禁（seg-4 修：sanitize_gate_env）
- 手动直连提交绕过门禁的代价：改 dispatch.mjs 行数（3189→3210→3218）没同步 repo-map.md，doc-drift 门禁抓到——**门禁设计有效，手动提交路径是漏洞**
- **改门禁脚本（ci/*.mjs、scripts/*.sh）过不了 pre-commit**：必须 DSH_LAND_GATE_UPDATE=1 + --no-verify + 留痕 .logs/gate-update-overrides.jsonl（人确认口径）——#269 三处全是门禁脚本改动，第一次提交被拦才走通
- worktree remove --force 权限拒绝（低权 agent 建的文件对 admin 是 deny-only ACE）——残留目录 D:/code/.worktrees/issue-268 留盘，salvage 副本在 salvage/issue-268-a2-*
- issue 编号别凭记忆引用：#269 是「三处断点」issue（本台账 seg-3/4/5），不是别的——close 前先 gh issue view 核对

## 命令池

- `export POOL_TOKEN="$(reg query HKCU\Environment /v POOL_TOKEN | awk ...)"`（注册表提取）
- `export MODELSCOPE_API_TOKEN="$(grep ... ~/.dsh/.credentials.yaml)"`
- `DSH_S4_AGENT=0 DSH_HEADLESS_PATCH=.logs/headless-model-free-strong.generated.yml bash ci/headless-task.sh`（冒烟）
- `DSH_LAND_GATE_UPDATE=1 bash ci/land.sh "提交说明"`（门禁脚本改动；凭据不 export——sanitize 已兜底）
- `bash scripts/verify.sh --bless`（测试数增长后同步基线）
