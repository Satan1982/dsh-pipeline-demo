# 段台账 · checkpoint-layer（issue #264 · 2026-12-11）

> runbook 10 弱档流水线台账。pre-flight 期望值由命令产出（主代理只填命令不填数）。
> pre-flight（2026-12-11 09:27 实测）：ci/checkpoint* 文件=0；eval 任务=19；checkpoints 目录=0；test-baseline=565 tests/1497 asserts。

## 段清单

| 段 | 内容 | acceptance（预注册） | 回滚点 | 预算 |
|---|---|---|---|---|
| seg-1 | 方案（外包 review 槽，方案外包变体） | ①方案验收命令进本台账 acceptance ②方案文件清单 vs 段范围 grep 对拍一致 ③方案引用 文件:行号 ls 验证存在 | plan.md 落盘前无改动 | ≤¥0.2 单次强档 |
| seg-2 | 实现 ci/checkpoint.mjs + ci/checkpoint.test.mjs | `node --test ci/checkpoint.test.mjs` exit 0 且断言数 ≥8；负向测试：破坏检查点文件内容（非法 UTF-8 字节）→ resume 判 fail exit≠0 | git checkout -- ci/ 回滚 | 自做 | 09:32 完成：11 测试全过（断言 33）；NUL 字节负向测试 exit≠0 ✓ |
| seg-3 | 评测集成 state/eval/tasks/eval-20.md | `node state/eval/run-eval.mjs` 跑批含 eval-20 且 PASS；期望值：eval 任务数 19→20（find 口径） | 删 eval-20.md | 自做 | 09:34 完成：20 任务全 PASS，两跑「两次一致」ALL_PASS |
| seg-4 | 收口：bless 基线 + verify + land + 关单 | `bash scripts/verify.sh` VERDICT PASS；`node state/eval/run-eval.mjs` ALL_PASS 两次一致；`gh issue view 264 --json state` = CLOSED | land 前 git reset | 自做 | 09:41 完成：commit 920a8b8 推 GitHub＋镜像 Gitee；issue #264 CLOSED（带证据评论）；gate-modified 走 allow:gate label＋--no-verify 留痕，GATE_UPDATE/GITEE_ALLOW_UNVERIFIED 均留痕 |

## 负向测试（seg-2 预注册破坏手法）

- 破坏手法：向检查点文件注入非法 UTF-8 字节（NUL 字节 0x00）→ resume 必须抛错 exit≠0（内容破坏须让读取抛错，合法 UTF-8 垃圾不触发——runbook 10 §9 死路）
- 破坏目标：解析路径（readFileSync + 结构解析），不是表头/不存在模式

## 评审 follow-up（09:53，commit ef86bf5）

评审（reviewer-checkpoint，VERDICT PASS 无高级别）三处中危＋低危已修：
- tmp 名随机 UUID（并发/symlink 劫持）；rename 失败删 tmp 再抛
- 回归 after() 只删自建文件（真实检查点不被连坐删除）
- slug 拒 Windows 保留名；内容行拒 ### 开头（节注入）；--exit 整数校验；parseArgs 不吞值；main 守卫 realpath 对齐
- 测试 11→16 全过；verify PASS（--bless 同 PR）；评测 ALL_PASS 两次一致；GitHub verify check success；Gitee 镜像同步；witness backfill 已签

## doc-drift 段（10:10，issue #265，已关单）

- 立项翻案：主代理探针判「断言密度低不立项」→ reviewer-glm-drift 实测 manual.md 25 处命令断言、repo-map.md 行数断言已漂 +69 无人察觉 → BUILD
- `ci/doc-drift.mjs`（113 行）：LINES_RE 行数断言（wc -l 口径，间隙允许一个收尾反引号——散文 `file`（N 行））＋CMD_RE 命令调用（带 --help 的跑 --help 断言 flag）；REPORT_RE 排除带日期报告；resolveRepoFile 多基准（''/ci/scripts/docs）
- 探针首跑抓 repo-map.md 三处真实漂移（3115→3184/473→476/653→670，已修）；假阳性两处已修（散文反引号错安、docs 基准缺失）
- 9 测试全过；verify PASS（--bless，基线随 d0202c4 入库）；eval-21 新增；评测两遍 ALL_PASS 一致（102000/102046）
- land 链：ef66708（feat）→ cd36f79（台账）→ d0202c4（bless 基线），witness backfill 补签 3 提交（HEAD 9bb84a30 覆盖），GitHub+Gitee 同步
- 中途 eval-13 曾红（witness 未覆盖新提交）→ backfill 后复绿——探针抓到真问题：land 链里 witness 补签不能忘
- follow-up 已落地：doc-drift 探针接入 maybeDistill 每日 job（9a4e50c，exit 1 只报不 gate）；repo-map.md 行数断言随改随修实证（3184→3189）
- 教训：land 链里 witness 补签不能忘——两次 eval-13 红都因新提交未签（backfill 后复绿）；verify.mjs 打印的是 witness 记录哈希不是 commit sha（排查时别被带偏）

## eval 扩容段（10:28，issue #266）

- 三评测任务（纯回归守卫，代码已存在）：eval-22 权限档矩阵（permission-policy 26 测试）、eval-23 witness 链分段（witness-cli verify-segment/gaps）、eval-24 dispatch 单实例守卫冒烟（--dry-run，实测常驻调度器存在直接退出 exit 0）
- 三条验收命令实测 exit 0；任务集 19→22；verify PASS + 评测两遍一致

## land.sh witness 自动补签段（11:00，issue #267）

- 根因：补签原来在推送后，3/5 验签要求 HEAD 先被覆盖——顺序倒置导致拒推；一天 eval-13 红三次同一根因
- 修复链（7 笔 follow-up，全部实测）：
  1. 补签移到提交后（b7ddb76）→ 后又改为**无条件跑**（脚本外已提交路径整段跳过）
  2. 注册 dispatch-ed25519 公钥进 governance/keys（链 key_id 与 keyring 同钥不同 id）
  3. WITNESS_KEY 只内联两步（全局导出污染 verify.sh 链状态敏感测试 fail=2）
  4. witness-cli skipped const→let（重复回填 TypeError 崩，补幂等回归测试）
  5. 补签范围改远端基线..HEAD（BASE_PRE 在脚本外提交路径恒空）
  6. witness 私钥路径 cygpath -w（MSYS /d/... 被 Windows node 解析成 D:\d\... ENOENT）
  7. 传给 git 的路径统一 Windows 形式 + push 显式 refspec main:main
     （MSYS 只在 argv 自动转换路径，环境变量不转换 → GIT_ASKPASS spawn 失败）
- 终态实测：门禁 fail 0 → LOG ✓ 已签 → 3/5 VERDICT: PASS → GitHub main=21e3c1f →
  Gitee 镜像 d41fb73..21e3c1f；工作树干净；评测两遍 ALL_PASS 一致
- 期间 github.com:443 间歇性不可达（Connection reset / Failed to connect），
  ls-remote 通而 push 不通是常态——重试 land.sh 即推上，不要改脚本
- eval-25 收录（幂等守卫）；评测三连稳 ALL_PASS

## 命令池（只许取自本台账 acceptance，禁现场生成）

- `node --test ci/checkpoint.test.mjs`
- `node state/eval/run-eval.mjs`
- `bash scripts/verify.sh`
- `bash scripts/verify.sh --bless`（seg-4：新增测试须同 PR bless 基线）
- `gh issue view 264 --json state -q .state`
- `node ci/doc-drift.mjs`（#265 每日 job 探针）
- `DSH_WITNESS_KEY=<私钥> node ci/trust/witness-cli.mjs backfill --from <base> --to HEAD`（#267 补签）
- `node ci/trust/verify.mjs --chain .logs/witness.jsonl --repo . --land <base> --keys governance/keys`（#267 推送前验签）

## 教训（本任务起手读，无则空）

- witness 补签必须在「提交后、推送前」：顺序倒置 = 3/5 验签拒推（#267 一天三踩）
- witness 链 key_id 与 governance/keys 的 key_id 可以不同（同钥不同 id）——按 key_id 解析会 unknown-key，注册公钥时两处都要对齐
- 全局导出 DSH_WITNESS_KEY 会污染 verify.sh 里链状态敏感测试（拿真密钥走错分支 fail=2）——只内联传
- backfill 幂等路径（已覆盖跳过）曾因 `const skipped++` 直接 TypeError——跳过分支也要有测试
- github.com:443 偶发不可达（api.github.com 可达）——推送失败先查网络再查脚本；ls-remote 通而 push 不通是间歇性故障，重试 land.sh 即推上
- 补签范围要「远端基线..HEAD」不是「提交前 main..HEAD」：land.sh 常被脚本外单独调用，那条路径 main==HEAD 范围恒空（#267 实测踩两次）
- MSYS /d/... 只在 argv 自动转换，环境变量不转换：喂 Windows 程序的路径（node 读私钥、git spawn askpass）必须 cygpath -w（#267 follow-up6/7）
- push 要显式 refspec main:main：非交互 shell 无 refspec 时 git 解析远端分支走凭据提示，GIT_ASKPASS 被绕过（could not read Username）
- eval 任务文件格式必须 `- 验收命令: \`…\``（YAML 行），bash 代码块 CMD_RE 抽不到 → exit 127
