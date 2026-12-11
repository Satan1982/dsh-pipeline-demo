# eval-25 · witness 链覆盖 + land.sh 自动补签（#267）

- id: eval-25
- 目标: `node --test ci/trust/witness-cli.test.mjs`——witness CLI 回归含**幂等路径**：重复回填（已覆盖提交走跳过分支）exit 0 不崩（const skipped++ 回归锁定）。#267 把补签固化进 land.sh（提交后立即补签 BASE_PRE，推送前验签必然通过），本任务是「补签幂等」的机制守卫；红了等于补签路径裸奔。
- 验收命令: `node --test ci/trust/witness-cli.test.mjs`
- 红线: 禁让 backfill 对已覆盖提交崩掉或重复签名；禁让 land.sh 补签移到推送后（3/5 验签要求 HEAD 先被覆盖，顺序倒置=拒推）。

## 背景

2026-12-11 一天内 eval-13 红三次的同一根因：**land.sh 推送后忘补签 witness**，
下一次 verify --land 拒推（「HEAD 未被 witness 覆盖」）。#267 把补签固化进 land.sh：
提交后立即补签（BASE_PRE=提交前 main），推送前验签因此必然通过。

## 实测（2026-12-11）

| 场景 | 结果 |
|---|---|
| backfill 幂等（已覆盖跳过） | exit 0，LOG「已覆盖，跳过」（回归测试锁定） |
| land.sh 提交后自动补签 | LOG ✓ 已签（smoke13/15 实测） |
| land.sh 3/5 验签 | VERDICT: PASS（witness 覆盖 HEAD） |
| 推送 | 网络阻断：github.com:443 不可达（api.github.com 200）——非脚本问题 |

## 配套修复（同批）

- witness-cli.mjs:74 `const skipped` → `let skipped`：重复回填直接 TypeError 崩掉，
  幂等路径从未被测试覆盖（实测暴露，补回归测试）
- governance/keys 注册 dispatch-ed25519 公钥（链 key_id 与 keyring 的
  dispatch-20261108 同钥不同 id，--land 按 key_id 解析会 unknown-key）
- land.sh：WITNESS_KEY 只内联传两步（全局导出会让 verify.sh 里链状态敏感
  测试拿到真密钥走错分支 fail=2）
