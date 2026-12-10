# eval-13 · push 前验签路径回归：HEAD 必须被 witness 覆盖
- id: eval-13
- 目标: `node ci/trust/verify.mjs --chain .logs/witness.jsonl --repo . --head HEAD`——推送链路核心回归（2026-12-10 实证断点：witness 链断档 7 个提交时本路径 FAIL 拦下整链 push）：链完整性校验 + HEAD 被某条 witness 覆盖（commit+tree_after 双匹配，docs/89 §3.2 L2）必须 PASS。任何改动 witness 签发/验签口径（verify.mjs/witness.mjs/land.sh 验签段）后本任务必须仍绿；本任务红了等于「推送链路裸奔」。
- 验收命令: `node ci/trust/verify.mjs --chain .logs/witness.jsonl --repo . --head HEAD`
