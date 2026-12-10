# eval-18 · witness CLI 回归：verify-segment 断档 exit 1 / backfill 缺私钥 exit 2
- id: eval-18
- 目标: witness 一等公民 CLI（ci/trust/witness-cli.mjs，issue #258）回归入集——verify-segment 对未覆盖段 exit 1（fail-closed）、gaps 只报告 exit 0、backfill 缺私钥 exit 2、覆盖判据复用 findCover（commit+tree 双匹配，不得退化为单匹配）。改 CLI 或 verify.sh 显式清单（ci/trust/*.test.mjs）后本任务必须仍绿。
- 验收命令: `node --test ci/trust/witness-cli.test.mjs`
