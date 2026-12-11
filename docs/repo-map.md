# repo map · dsh-pipeline-demo（静态索引）

> 按 code-repo-map skill 产物格式生成（目录树 top 3 层 + AGENTS.md 指针 + 关键文件清单）。
> 索引过期（仓变更）后重跑；起手读本索引，再精准 grep 下钻，不裸 grep 全仓。

## 目录树（关键 2-3 层）

```
dsh-pipeline-demo/
├── AGENTS.md                  # 项目契约（开工先读，见下「AGENTS.md 指针」）
├── package.json               # scripts: lint/test/build/verify/distill；engines node>=20
├── .github/workflows/         # ci.yml（PR 门禁）+ release.yml（v* tag 发版）
├── .githooks/                 # worktree core.hooksPath 指向它，commit 时跑机械评审
├── ci/                        # 调度器与门禁全家桶（~90 文件，每模块带 *.test.mjs）
│   ├── dispatch.mjs           # 常驻调度器主循环（3189 行）
│   ├── semantic-review.mjs    # 语义评审团（476 行）
│   ├── review.mjs             # 机械规则评审（只看 diff 形状）
│   ├── event.mjs              # 事件落盘 + ALERT.md 停机单原子写
│   ├── plan.mjs               # 规格 → 任务批量建单（--graph/--dry/--create）
│   ├── constitution-gate.mjs  # 宪法机械评审门（Spec Kit 第 0 环：constitution.md 存在+五节齐全）
│   ├── land.sh                # 一次性落地（门禁+提交+验签+push+镜像 Gitee）
│   ├── release.sh             # 发版（版本+tag+--push 退避重试）
│   ├── watch.sh               # 后台等待（替代 sleep+tail 轮询）
│   ├── failures.mjs           # 失败指纹库（signature/classifyCause/stats/repair）
│   ├── distill-failures.mjs   # 指纹库蒸馏进 Hindsight bank pipeline::failures
│   ├── pool-block.mjs         # 免费池不可用挂起判定（freePoolDecision）
│   ├── trust/                 # witness 签名信任链（verify.mjs + keys）
│   ├── precommit.mjs          # commit 时机械评审（禁改 workflows/禁删测试）
│   └── *.test.mjs             # 每模块同名单测（node --test 直接跑）
├── scripts/
│   ├── verify.sh              # 唯一门禁入口（基线+断言指纹+lint，--bless 重算基线）
│   ├── integration.sh         # 跨切片集成验收（specs/<slug>/integration.md 逐块执行）
│   ├── assert-guard.mjs       # 断言内容指纹守卫（改写/删/未 bless 新增都拦）
│   ├── build.js               # 构建 dist/*.tgz + build-info.json
│   └── test-baseline.txt / assert-baseline.txt   # 强制基线（只增不降）
├── src/                       # 生产代码 + colocated *.test.js（零运行时依赖）
├── docs/
│   ├── dispatch.md            # 调度器机制全解（670 行，评审团/指纹库/设计院层）
│   ├── architecture.md        # 流水线全景（人写 issue → 机器人写码 → 三道门禁 → PR）
│   ├── manual.md              # 人工操作手册
│   ├── specs/                 # 规格层：_template/（模板，含 constitution.md）+ ledger/（现成样例，含宪法样例）
│   ├── failures.jsonl         # 失败指纹库（.gitignore 忽略，不入库）
│   └── research/              # 产品调研（products.md 等）
├── governance/
│   └── keys/                  # 签名公钥 dispatch-20261108.pub.pem + keys.jsonl 轮换记录
├── .logs/                     # 尝试日志（.gitignore；7 天保留，pruneLogs 清理）
└── .worktrees/                # 调度器隔离工作树（运行时生成，issue-<n> 目录）
```

## AGENTS.md 指针（关键契约节行号）

| 行号 | 节 | 一句话 |
|---|---|---|
| `AGENTS.md:3` | Build / verify commands | 门禁 `bash scripts/verify.sh`；Pass^3 与种子缺陷集命令 |
| `AGENTS.md:12` | Rules | 不许为绿删测试/断言；基线强制；one PR = one vertical slice |
| `AGENTS.md:25` | Layout | src/ 生产码、verify.sh 唯一门禁入口、CI workflow |
| `AGENTS.md:43` | Releasing | token 在仓外；`gh-push.sh` 推 main/tag |
| `AGENTS.md:53` | 自动化出口 | 默认 CI 绿即停；`merge:auto` 标签才自动 squash 合并 |
| `AGENTS.md:59` | 验收与红线 | 工单必须有 `### 验收命令`；VERDICT 行口径；红线靠 .githooks 机械执行 |
| `AGENTS.md:66` | Cloud model access | 免费池场景端点（bulk/code/reason/memory），**never hardcode model names** |
| `AGENTS.md:87` | 通用规范 | 长任务续跑/重启/交接/调研六工作区通用节 |

## 关键文件清单（一句话职责）

| 文件 | 职责 |
|---|---|
| `ci/dispatch.mjs` | 常驻调度器主循环：领单→隔离 worktree→跑 agent→机械+语义评审→开 PR→（merge:auto 时）合并；notifyEvent 写 events.jsonl + ALERT.md 停机单 |
| `ci/semantic-review.mjs` | 语义评审团 reviewWithPanel：免费档先跑，给不出裁决才切付费面板并留痕 paidUsed/escalatedFrom；全跳过 missing→ok:false（fail-closed） |
| `ci/event.mjs` | 事件记录（events.jsonl）+ writeAlert 停机单原子写（先写 .tmp 再 rename） |
| `scripts/verify.sh` | 唯一门禁入口：测试基线 + 断言指纹 + lint 全过才算绿；`--bless` 重算基线（v3 起不进自动流程） |
| `ci/land.sh` | 一次性落地：跑门禁→提交→验 witness 签名链→push（https 失败回退 SSH）→镜像 Gitee |
| `governance/keys/` | 信任链公钥 + 轮换记录（land.sh 验签依据） |
| `ci/plan.mjs` | 规格入口：spec→tasks 表格→批量建 issue，依赖转 `dep-on:T*` 标签；建单前过宪法门并把宪法要点注入 issue 正文 |
| `ci/constitution-gate.mjs` | 宪法机械评审门（Spec Kit 第 0 环）：`docs/specs/<slug>/constitution.md` 存在且五节齐全才放行，缺失/缺节 exit 1；`--selftest` 四路径自测 |
| `ci/failures.mjs` | 失败指纹库：signature 规范化 + classifyCause 归因（环境/基线/写错） |
| `ci/distill-failures.mjs` | 指纹库蒸馏摘要写 Hindsight bank pipeline::failures（三机共享） |
| `ci/pool-block.mjs` | 免费池不可用（余额不足/连续 0 token）→ 挂起 agent:blocked 而不是烧钱 |
| `scripts/integration.sh` | 跨切片集成验收：执行 specs/<slug>/integration.md 的 bash 代码块 |
| `docs/dispatch.md` | 调度器机制全解（评审团/评审层/验收命令/rebase/指纹库/设计院层，免费池挂起） |

## 抽查记录（生成时验证）

- 路径 3/3 真实存在：`ci/dispatch.mjs`、`ci/event.mjs`、`scripts/verify.sh`（ls 实存）【已核验】
- 行号 3/3 真实：`AGENTS.md:66` Cloud model access 节【已核验】；`docs/dispatch.md:506` 设计院层节标题【已核验】；`ci/semantic-review.mjs:365-372` missing→ok:false【已核验】
