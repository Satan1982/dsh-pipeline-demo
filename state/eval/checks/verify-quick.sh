#!/usr/bin/env bash
# 弱档迭代快速通道（P3，2026-12-10 doubao 评审）：只跑安全关键子集，不做全量门禁。
# 为什么存在：全量 verify.sh 含全量单测+基线守卫+pack，对弱档无人值守会话「入口变重」是
# fail-closed 的体验代价。快速通道让迭代循环秒级反馈。
# 安全边界（不可破）：本脚本不是门禁替代品——land.sh:41 推送前仍强制跑全量 verify.sh，
# 基线守卫/pack/全量单测只在那里生效。用快速通道跳过全量 = 迭代期行为，推送前必须全量。
# 子集口径：fail-closed/安全决策相关的 6 个单测文件（权限分档/witness 密钥环/intake 拒单/
# 宪法门/门禁覆盖/语义评审），其余单测靠全量门禁兜底。
set -euo pipefail
cd "$(dirname "$0")/../../.."

# 本机 PATH 里没有 node/pnpm（见 AGENTS.md）——与 verify.sh 同款自补。
if ! command -v node >/dev/null 2>&1; then
  INSTALL=${DSH_INSTALL:-$HOME/AppData/Local/Programs/DeepSeek Harness}
  NODE_BIN_DIR="$INSTALL/resources/runtime/primary-runtime/dependencies/node/bin"
  if [ -x "$NODE_BIN_DIR/node.exe" ] || [ -x "$NODE_BIN_DIR/node" ]; then
    export PATH="$NODE_BIN_DIR:$PATH"
  fi
fi
if [ -z "${PNPM_CLI:-}" ]; then
  INSTALL=${DSH_INSTALL:-$HOME/AppData/Local/Programs/DeepSeek Harness}
  CAND="$INSTALL/resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.cjs"
  if [ -f "$CAND" ]; then
    export PNPM_CLI="$CAND"
  fi
fi

QUICK_LIST="ci/permission-policy.test.mjs ci/trust-keys.test.mjs ci/intake-check.test.mjs ci/constitution-gate.test.mjs ci/gate-override.test.mjs ci/semantic-review.test.mjs"

echo "== lint =="
bash scripts/lint.sh

echo "== quick unit =="
TEST_OUT=$(node --test --test-reporter=tap $QUICK_LIST 2>&1 || true)
printf '%s\n' "$TEST_OUT"
CUR_FAIL=$(printf '%s\n' "$TEST_OUT" | sed -n -e 's/^# fail \([0-9][0-9]*\)$/\1/p' -e 's/^ℹ fail \([0-9][0-9]*\)$/\1/p' | tail -1)
if [ "${CUR_FAIL:-1}" != "0" ]; then
  echo "quick unit 失败：fail=${CUR_FAIL:-unknown}" >&2
  exit 1
fi

echo "== build =="
node scripts/build.js

echo "quick 通过（子集 ${QUICK_LIST}）；推送/合并前仍须全量 bash scripts/verify.sh（land.sh 已强制）"
echo "VERDICT: PASS"
