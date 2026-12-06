#!/usr/bin/env bash
# headless-task.sh — 本机无人值守编程入口
#
# 用法:
#   bash ci/headless-task.sh "任务描述"
#   printf '%s' "任务描述" | bash ci/headless-task.sh -
#   DSH_HEADLESS_DRY=1 bash ci/headless-task.sh "任务描述"   # 只打印将生效的路由/权限，不跑
#
# 它会:
#   1. 挂 **显式指定**的模型路由 patch（DSH_HEADLESS_PATCH）；不再默认挂任何路由。
#      本地大模型档已停用（2026-11-08 用户裁决），未给 patch 就直接 fail-closed（exit 1）。
#   2. 权限分档（方案 B，2026-12-06）：DSH_PERMISSION_MODE=ask|auto|never，默认 auto
#      （旧的单一档 workspace-write 被三档取代；显式传旧值原样透传，不在本入口解释）。
#   3. DSH_HEADLESS_ALLOW_CREDS=1 时才回退到旧行为：从 ~/.dsh/.credentials.yaml 取 key
#      （不落盘、不回显），并把默认 patch 换回 $SECRETS_DIR/headless-model.yml
#      —— 但 never 档与它显式互斥，同开即 exit 1（fail-closed，不读凭据）。
#
# 为什么不再有默认本地档: 用户裁决「新方案以后都停用本地大模型」；保留本地默认等于把
# Lemonade 重新焊回主流程。入口只认显式路由，缺 patch 就把「没有可用模型」暴露成环境
# 失败，而不是悄悄跑本地。凭据档仍是显式 opt-in，凭据类变量一律由调用方决定。
set -uo pipefail

INSTALL="${DSH_INSTALL:?未设置 DSH_INSTALL：指向 DeepSeek Harness 安装目录}"
DSH_BIN="$INSTALL/resources/runtime/cli/bin/dsh.cmd"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SECRETS_DIR="${DSH_SECRETS_DIR:-$ROOT/../.secrets}"
CREDS="${DSH_CREDENTIALS:-$HOME/.dsh/.credentials.yaml}"

# 计划任务（以及任何干净 shell）里 PATH 没有 node，也没有 PNPM_CLI：
# verify.sh 的 pack 步骤会因为没有包管理器而失败。这里自己补齐，让入口自足。
BUNDLE="$INSTALL/resources/runtime/primary-runtime/dependencies"
if [ -d "$BUNDLE/node/bin" ]; then
  case ":$PATH:" in
    *":$BUNDLE/node/bin:"*) ;;
    *) export PATH="$BUNDLE/node/bin:$PATH" ;;
  esac
fi
export PNPM_CLI="${PNPM_CLI:-$BUNDLE/pnpm/bin/pnpm.cjs}"

# 权限分档（方案 B）：策略档 ask/auto/never（dispatch 注入的就是它），映射成运行时档。
# 运行时 sandbox-policy 插件直接读 DSH_PERMISSION_MODE，合法值只有
# read-only | workspace-write | danger-full-access（2026-12-06 实测：传 auto →
# ValidationError → working-directory/fs/全部工具 pending，eval-06/07 补跑失败的根因）。
# 映射（ci/permission-policy.mjs runtimeMode 同源）：auto→workspace-write；
# ask→read-only（无人值守没有审批人，「停下等人」退化为「不写」，fail-closed）；
# never→read-only（策略层另加 never deny：凭据/基线/推送）。
# 旧调用方直接给运行时档（workspace-write 等）：按旧单一档=auto 解释，执行原样透传。
PERMISSION_RAW="${DSH_PERMISSION_MODE:-auto}"
case "$PERMISSION_RAW" in
  ask|auto|never)
    PERMISSION_POLICY="$PERMISSION_RAW"
    case "$PERMISSION_RAW" in
      auto) export DSH_PERMISSION_MODE="workspace-write" ;;
      ask|never) export DSH_PERMISSION_MODE="read-only" ;;
    esac
    ;;
  read-only|workspace-write|danger-full-access)
    PERMISSION_POLICY="auto"
    export DSH_PERMISSION_MODE="$PERMISSION_RAW"
    ;;
  *)
    echo "DSH_PERMISSION_MODE 非法：$PERMISSION_RAW（策略档 ask/auto/never，或运行时档 read-only/workspace-write/danger-full-access）" >&2
    exit 1
    ;;
esac

# worktree 的 owner 是 Administrator，低权 agent 跑 git 会报 dubious ownership。修复放在
# dsh-agent 的用户级 .gitconfig（[safe] directory=*，由提权通道写入），**不要**用 GIT_CONFIG_* env：
# 2026-11-08 实测 DSH 起工具子进程时会滤掉名字含 KEY 的变量——GIT_CONFIG_KEY_0 丢失，
# 只剩 COUNT/VALUE_0，git 报 `missing config key GIT_CONFIG_KEY_0`，所有 git 命令全红（#128/#132）。

ALLOW_CREDS="${DSH_HEADLESS_ALLOW_CREDS:-0}"

# never 档 × 凭据读取显式互斥（方案 B，fail-closed：沿用本脚本 :84-92 的显式 exit 1 风格）：
# never = 永不放行（含读凭据），却又要开 CREDS，等于把「永不放行」静默降级成「放行」——
# 这是安全洞，宁可 exit 1。放在读凭据之前：冲突时连凭据文件都不碰（不读凭据）。
if [ "$PERMISSION_POLICY" = "never" ] && [ "$ALLOW_CREDS" = "1" ]; then
  echo "权限互斥：策略档 never 与 DSH_HEADLESS_ALLOW_CREDS=1 不能同开（never 档永不放行读凭据）" >&2
  exit 1
fi

if [ "$ALLOW_CREDS" = "1" ]; then
  # 旧行为（显式 opt-in）：需要真 key 的路由才走这里。默认 patch 也跟着回到 .secrets 那份。
  PATCH="${DSH_HEADLESS_PATCH:-$SECRETS_DIR/headless-model.yml}"
  if [ -z "${SILICONFLOW_API_KEY:-}" ]; then
    SILICONFLOW_API_KEY=$(grep -m1 '^  SILICONFLOW_API_KEY:' "$CREDS" 2>/dev/null \
      | sed 's/^[^:]*:[[:space:]]*//' | tr -d '\r\n')
    export SILICONFLOW_API_KEY
  fi
  if [ -z "${DEEPSEEK_API_KEY:-}" ]; then
    _ds=$(grep -m1 '^  DEEPSEEK_API_KEY:' "$CREDS" 2>/dev/null | sed 's/^[^:]*:[[:space:]]*//' | tr -d ' \r\n')
    if [ -n "$_ds" ]; then DEEPSEEK_API_KEY="$_ds"; export DEEPSEEK_API_KEY; fi
    unset _ds
  fi
  if [ -z "${MODELSCOPE_API_TOKEN:-}" ]; then
    _ms=$(grep -m1 '^  MODELSCOPE_API_TOKEN:' "$CREDS" 2>/dev/null | sed 's/^[^:]*:[[:space:]]*//' | tr -d ' \r\n')
    if [ -n "$_ms" ]; then MODELSCOPE_API_TOKEN="$_ms"; export MODELSCOPE_API_TOKEN; fi
    unset _ms
  fi
else
  # 新方案：不再有默认本地路由。路由 patch 必须由调用方显式给出（调度器经 job.patch）。
  PATCH="${DSH_HEADLESS_PATCH:-}"
fi

if [ "${DSH_HEADLESS_DRY:-}" = "1" ]; then
  # 那 6 行是给机器读的契约，别往里加字段。
  # mode= 策略档（ask/auto/never，dispatch 注入口径）；permission_mode= 运行时档
  # （read-only/workspace-write/danger-full-access，sandbox-policy 实际收到的值）。
  echo "mode=$PERMISSION_POLICY"
  echo "permission_mode=$DSH_PERMISSION_MODE"
  echo "keys=$([ "$ALLOW_CREDS" = "1" ] && echo on || echo off)"
  echo "patch=$PATCH"
  echo "patch_exists=$([ "$PATCH" ] && [ -f "$PATCH" ] && echo yes || echo no)"
  echo "local=off"
  exit 0
fi

if [ "$#" -eq 0 ]; then
  echo "usage: $0 \"task text\"   |   printf '%s' \"task\" | $0 -" >&2
  exit 2
fi

if [ -z "$PATCH" ]; then
  echo "未指定模型路由 patch：本地大模型档已停用（2026-11-08 裁决）；请显式设置 DSH_HEADLESS_PATCH（或 DSH_HEADLESS_ALLOW_CREDS=1 走凭据档）" >&2
  exit 1
fi

if [ ! -f "$PATCH" ]; then
  echo "模型路由 patch 不存在：$PATCH" >&2
  exit 1
fi
# DSH_HEADLESS_JSON=1 时输出 newline-delimited 事件流（调度器据此统计 token 用量）。
JSON_ARGS=()
if [ "${DSH_HEADLESS_JSON:-}" = "1" ]; then
  JSON_ARGS=(--json)
fi

# DSH_SESSION_ID 只用来「接着上一次没跑完的会话跑」：限流/进程启动失败这类环境噪声时，
# 复用同一个 session 比每次重新开一个更省上下文，也不会在 ~/.dsh/sessions 里再堆一个目录。
#
# 但它是**宿主进程自己也会设**的变量：从某个 DSH 会话的 shell 里手工调用这个脚本时，
# 环境里已经带着那个会话的 id，一旦拿去 --session-id 就会被 headless runner 拒绝
# （"runs under an agent preset the one-shot runner does not compose"）。
# 所以只认显式开关：调度器续跑时同时设 DSH_HEADLESS_RESUME=1（ci/dispatch.mjs 的 runEnv）。
SESSION_ARGS=()
if [ -n "${DSH_HEADLESS_RESUME:-}" ] && [ -n "${DSH_SESSION_ID:-}" ]; then
  SESSION_ARGS=(--session-id "$DSH_SESSION_ID")
elif [ -n "${DSH_SESSION_ID:-}" ]; then
  echo "⚠ 忽略继承来的 DSH_SESSION_ID（不是本入口要续的会话；需要续跑请同时设 DSH_HEADLESS_RESUME=1）" >&2
fi

# 别用 dsh.cmd 传任务：它是 .cmd 批处理，任务文本里的 `<` `>`（比如要写 HTML 注释）
# 会被 cmd.exe 当成重定向，报「系统找不到指定的文件」而不是跑任务（2026-11-06 实测）。
# 直接起 Electron 的 node 入口，参数不经过 cmd.exe 解析。
DSH_EXE="$INSTALL/DeepSeek Harness.exe"
DSH_CLI="$INSTALL/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js"
run_headless() {
  # 只查 exe：cli.js 在 app.asar 里，bash 的 -f 看不到它。
  if [ -x "$DSH_EXE" ]; then
    ELECTRON_RUN_AS_NODE=1 exec "$DSH_EXE" --expose-internals "$DSH_CLI"       --profile headless --patch "$PATCH" "${SESSION_ARGS[@]}" "${JSON_ARGS[@]}" "$@"
  fi
  exec "$DSH_BIN" --profile headless --patch "$PATCH" "${SESSION_ARGS[@]}" "${JSON_ARGS[@]}" "$@"
}

if [ "$1" = "-" ]; then
  run_headless -
fi
run_headless "$@"
