# 项目宪法：<功能名>

> 复制到 `docs/specs/<功能名>/constitution.md` 后填写。这是 Spec Kit 流程的第 0 环：
> 在 spec / design / tasks **之前**定下的项目级不可违反规则集。
> `ci/plan.mjs` 建单前会机械校验本文件存在且五节齐全（`ci/constitution-gate.mjs`），
> 校验不过就不建单；issue 正文自动注入本节要点——宪法是机器可核对的约束源，
> 不是写给 agent 看的参考建议。每条规则都要可判定：能说出「怎么算违反」才算数。

## 项目宪法

- 本仓是零运行时依赖的 Node ESM 流水线（`src/` 生产码 + `ci/` 调度与门禁 + `scripts/` 构建验收）：只用 `node:` 内置模块，测试用 `node --test`。
- 唯一门禁入口是 `bash scripts/verify.sh`；一切「做完了」以它打印 `VERDICT: PASS` 为准，没有第二条裁决通道。
- 规格从 `docs/specs/<slug>/` 走：三段式 spec → design → tasks 齐全才能拆任务建单。
- 违反即拒：往 `package.json` 加运行时依赖（如 `left-pad`）——没有 license 检查与人工批准，提交直接拒。

## 不可违反规则

- 不许为绿删测试 / 删断言：测试基线（`scripts/test-baseline.txt`）只增不降；新增测试必须同 PR 跑 `bash scripts/verify.sh --bless` 更新基线。
- 每张工单必须有 `### 验收命令` 段，末行打印 `VERDICT: PASS` 或 `VERDICT: FAIL <原因>`；`FAIL` 一律失败，`PASS` 但 `exit != 0` 也失败。
- 一个 PR = 一个垂直切片 = 端到端可跑；不顺手夹带无关改动。
- 改门禁脚本（`scripts/verify.sh`、基线文件、`ci/*.mjs` 评审规则）不再有本地放行开关：走 `git commit --no-verify` + PR 里说明原因，push 时验签留痕。
- 违反即拒：把 `fail` 的测试改松让门禁变绿，而不去修被测代码。

## 风格约定

- 新代码注释用中文起步（仓约定），标识符与命令用英文；文档与 issue 正文用中文。
- 引用文件位置带路径与行号（`ci/plan.mjs:100`），不写「那个建单脚本」这类指代。
- 机械评审规则只维护一套（`ci/review.mjs`）：precommit 与 push 前评审共用同一份判定，不另起平行规则。
- 违反即拒：同一个「禁止」规则在 `ci/review.mjs` 与提示词里各写一份且措辞不一致。

## 安全红线

- 凭据（token / 私钥 / 密码）不进仓、不进上下文、不进交付物；token 文件放仓外（`<secrets 目录>`），`.gitignore` 挡住一切疑似凭据路径。
- 不许改 `.github/workflows/*`，除非任务本身就是 CI；门禁 workflow 改动走人工评审。
- 破坏性命令（`rm -rf` / `git clean -xdf` / `git restore .`）先列绝对路径留痕再执行，禁吞错后称成功。
- 凭据读取边界由入口层（`ci/headless-task.sh`）决定，任务层不得自行扩大读取范围。
- 违反即拒：把 token 写进源码、docs 或 issue 正文——哪怕是「示例」。

## 评审标准

- 两道评审都要过：机械评审（`.githooks` → `ci/precommit.mjs`，只看 diff 形状）+ 语义评审团（`ci/semantic-review.mjs`，免费档先跑、拿不出裁决才切付费并留痕）。
- 改动必须能说清「还影响谁」：下游消费者、上游触发方、相邻系统、失败路径，四项扫完再报完成。
- 修完一个点要主动报连锁影响，不修一层报一层等追问。
- 验收以实测为准：说「能 / 已修好」必须附实测输出或行号，否则标【未核验】。
- 违反即拒：PR 描述里没有影响面说明就合并——下游炸了没人知道为什么。
