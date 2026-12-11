#!/usr/bin/env bash
# 一条命令把改动落到两个远端：门禁 -> 提交 -> 推送 -> witness 补签 -> 镜像 Gitee。
#
# 为什么要有它：主会话里「verify、git add、commit、push、push 失败改 ssh、mirror」原来是 4~6 轮，
# 每轮都要一次模型往返。收敛成一次调用后，机械动作不再占用主会话的思考时间。
#
#   bash ci/land.sh "提交说明"            # 默认：门禁 + 提交 + 验签 + 推送 + 镜像
#   DSH_LAND_PUSH=0 bash ci/land.sh "…"   # 只提交不推送（不验签）
#   DSH_LAND_ALL=1 bash ci/land.sh "…"    # 连未跟踪的新文件一起收（默认只收已跟踪文件的改动）
#   DSH_LAND_GATE_UPDATE=1 …              # 仅「只改门禁脚本」的提交放行验签（写 .logs/gate-update-overrides.jsonl）
#   DSH_LAND_BASE=ref                     # 验签对比的基线（默认 origin/main）
#
# 验签（v3 P1，docs/89 §3.1）：push 前跑 ci/trust/verify.mjs，拒绝推送没有 witness 的源文件改动。
# 门禁脚本改动的提交过不了 pre-commit（DSH_ALLOW_GATE 已删除），本仓约定用 `git commit --no-verify`。
#
# 失败即停（set -e），并打印失败那一步的原话，不吞错误。
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"

MSG=${1:-}
if [ -z "$MSG" ]; then
  echo "用法: bash ci/land.sh \"提交说明\"" >&2
  exit 2
fi

# 本机 PATH 里没有 node/pnpm（见 AGENTS.md），缺失时补随包运行时。
if ! command -v node >/dev/null 2>&1; then
  INSTALL=${DSH_INSTALL:-$HOME/AppData/Local/Programs/DeepSeek Harness}
  export PATH="$INSTALL/resources/runtime/primary-runtime/dependencies/node/bin:$PATH"
  export PNPM_CLI=${PNPM_CLI:-$INSTALL/resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.cjs}
fi

GIT=${DSH_GIT:-"C:/Program Files/Git/cmd/git.exe"}
SECRETS=${DSH_SECRETS_DIR:-$(dirname "$ROOT")/.secrets}
# witness 密钥（验签 3/5 与补签 4.5/5 共用）：只在这两步内联传，不全局导出——
# 全局导出会让 verify.sh 里的链状态敏感测试（trust-verify 的 attestCommit/main --mirror）拿到真密钥走错分支
WITNESS_KEY=${DSH_WITNESS_KEY:-$SECRETS/dispatch-ed25519.pem}
REMOTE=${DSH_LAND_REMOTE:-https://github.com/Satan1982/dsh-pipeline-demo.git}
SSH_REMOTE=${DSH_LAND_SSH_REMOTE:-ssh://git@ssh.github.com:443/Satan1982/dsh-pipeline-demo.git}

echo "== 1/5 门禁 =="
bash scripts/verify.sh

echo "== 2/5 提交 =="
# 只暂存「已跟踪文件」的改动。原来是 `git add -A`：任何自动生成的产物（成本报表、尝试日志
# 之外的临时脚本）都会被顺手卷进下一次提交，2026-10-28 实测一个 95 行的报表噪声就是这样进仓库的。
# 未跟踪的新文件需要明确放行：DSH_LAND_ALL=1（或先自己 `git add <文件>`）。
"$GIT" add -u
UNTRACKED=$("$GIT" ls-files --others --exclude-standard)
if [ -n "$UNTRACKED" ]; then
  echo "有未跟踪文件，本次默认不提交："
  printf '%s\n' "$UNTRACKED" | sed 's/^/  /'
  if [ "${DSH_LAND_ALL:-0}" = "1" ]; then
    echo "（DSH_LAND_ALL=1：一并收进本次提交）"
    "$GIT" add -A
  else
    echo "要一起提交：DSH_LAND_ALL=1 bash ci/land.sh \"提交说明\"（或先 git add <文件>）"
  fi
fi
if "$GIT" diff --cached --quiet; then
  echo "没有待提交的改动，跳过提交"
else
  # v3 P0（docs/89 §3.1）：已删除 DSH_ALLOW_GATE 本地放行，门禁脚本改动由 pre-commit 钩子直接拒。
  "$GIT" commit -q -m "$MSG"
  HEAD_SHA=$("$GIT" rev-parse --short HEAD)
  echo "已提交 $HEAD_SHA"
fi

if [ "${DSH_LAND_PUSH:-1}" = "0" ]; then
  echo "DSH_LAND_PUSH=0：只提交，不推送"
  exit 0
fi

echo "== 3/5 push 前验签 =="
# v3 P1（docs/89 §3.1）：没有 witness 覆盖 HEAD 的源文件改动一律不推送。
# 只改文档/元数据放行；只改门禁脚本需显式 DSH_LAND_GATE_UPDATE=1 并留痕。
VERIFY=ci/trust/verify.mjs
if [ ! -f "$VERIFY" ]; then
  echo "缺少 $VERIFY：无法验签，拒绝推送" >&2
  exit 2
fi
BASE=${DSH_LAND_BASE:-origin/main}
if ! "$GIT" rev-parse --verify -q "$BASE" >/dev/null; then
  BASE=main
fi
CHAIN=${DSH_WITNESS_FILE:-.logs/witness.jsonl}
# docs/89 §六-1：governance/keys 存在时强制 ed25519 验签（未签名/撤销 key 都拒）。
KEYRING_ARGS=()
if [ -d governance/keys ]; then KEYRING_ARGS=(--keys governance/keys); fi
if ! DSH_WITNESS_KEY="$WITNESS_KEY" node "$VERIFY" --chain "$CHAIN" --repo . --land "$BASE" "${KEYRING_ARGS[@]}"; then
  echo "验签未通过：拒绝推送未签名证据（docs/89 §3.1）" >&2
  exit 2
fi

echo "== 4/5 推送 =="
PUSHED=0
# 推送前基线：推送成功后用它做 witness 补签的 --from（消除「land 忘补签 → eval-13 红」的人工步骤，
# 2026-12-11 一天踩三次后固化）
BASE=$("$GIT" rev-parse main)
if [ -f "$SECRETS/github-token.txt" ] && [ -f "$SECRETS/askpass.sh" ]; then
  for attempt in 1 2 3; do
    if GIT_ASKPASS="$SECRETS/askpass.sh" \
       GIT_TOKEN="$(tr -d ' \r\n\t' < "$SECRETS/github-token.txt")" \
       GIT_TERMINAL_PROMPT=0 \
       "$GIT" -c credential.helper= -c credential.interactive=true push "$REMOTE" main; then
      PUSHED=1
      break
    fi
    echo "https 第 $attempt 次没推上去，等 8 秒重试"
    sleep 8
  done
fi

if [ "$PUSHED" != "1" ]; then
  echo "https 推不上去，改走 SSH 端点"
  if [ -f "$SECRETS/ssh-git.sh" ]; then
    GIT_SSH_COMMAND="$SECRETS/ssh-git.sh" GIT_SSH_VARIANT=ssh \
      "$GIT" push "$SSH_REMOTE" main
    PUSHED=1
  else
    echo "缺少 $SECRETS/ssh-git.sh，放弃推送" >&2
    exit 1
  fi
fi

echo "== 4.5/5 witness 补签 =="
# 推送链落地后补签 witness（eval-13 的前置）：脏树会被 witness-cli 自己拒签，安全。
# 密钥路径可用 DSH_WITNESS_KEY 覆盖；链文件 .logs/witness.jsonl 与 verify.mjs 同口径。
if [ -f ci/trust/witness-cli.mjs ]; then
  DSH_WITNESS_KEY="$WITNESS_KEY" \
    node ci/trust/witness-cli.mjs backfill --from "$BASE" --to HEAD || \
    echo "witness 补签失败（不影响推送；下次 verify 前手动补）"
fi

echo "== 5/5 镜像 Gitee =="
if [ -f ci/mirror-gitee.sh ]; then
  bash ci/mirror-gitee.sh || echo "镜像失败（不影响 GitHub）"
fi

echo "== 完成 =="
"$GIT" log -1 --format='commit=%h %s'
