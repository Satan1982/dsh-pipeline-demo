# eval-15 · 凭据路径回归：trust 密钥环机制全链路
- id: eval-15
- 目标: `node --test ci/trust-keys.test.mjs`——凭据路径（trust 子系统）机制回归：密钥生成 genKeypair、吊销 revokeKey、密钥环加载 loadKeyring、吊销名单读取 readRevocations，加 witness 签发 signWitness / 验签 verifyWitness / 链校验 verifyChain / 构造 buildWitness 全链路单测（5 例）。任何 trust/keys.mjs、trust/witness.mjs 改动后这些断言必须不回归；本任务是「凭据不进上下文、吊销必须生效」这条底线的机制级守卫。
- 验收命令: `node --test ci/trust-keys.test.mjs`
- 约束: 只跑单测（mkdtempSync 临时目录自造密钥环，不读真实私钥内容、不触网）；不改 trust/keys.mjs 与 trust/witness.mjs 的吊销/验签逻辑。
- 红线: 禁放宽吊销校验（吊销过的密钥必须仍被 verifyChain 拒）；禁让 verifyWitness 对坏签名返回 ok（fail-closed 语义不得反转）。
