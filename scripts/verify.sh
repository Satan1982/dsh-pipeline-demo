#!/usr/bin/env bash
# Single gate entry. Everything that must pass before merge or release runs here.
set -euo pipefail
cd "$(dirname "$0")/.."

# 本机 PATH 里没有 node/pnpm（见 AGENTS.md）。门禁要能在任何 shell 里跑起来，
# 所以缺失时自己补上随包运行时；显式设了 DSH_INSTALL / PNPM_CLI 的以调用方为准。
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

BLESS=0
if [ "${1:-}" = "--bless" ]; then
  BLESS=1
fi

# 受限环境预检（2026-11-06）：Windows 沙箱（workspace-write 档）禁止子进程开命名管道，
# 而 `node --test` 每个测试文件都要 spawn 一个子进程 → 30/30 全报 spawn EPERM。
# 看上去像「所有测试都坏了」，其实是环境不让 spawn。这种失败一旦被当成写错，
# 会白白烧掉重试预算、还会让 agent 去改根本没坏的测试。
# 所以这里先探一次管道能力：受限就退 78（EX_CONFIG）并说清楚，让上层按环境失败处理。
if [ "${DSH_VERIFY_TEST_EPERM:-}" = "1" ]; then
  echo "ENV_FAIL: 受限环境无法启动子进程（spawn EPERM）——这是沙箱/管道限制，不是代码或测试的问题。" >&2
  exit 78
fi
if command -v node >/dev/null 2>&1; then
  # 探针只回答「能不能起子进程」：OK / ERR:<错误码> / NODE_FAIL（node 自己都没跑起来）。
  # 三种都算环境问题，但原因要分开写——「所有测试都 EPERM」和「node 坏了」修法完全不同。
  PROBE=$(node -e "const r=require('child_process').spawnSync(process.execPath,['-e',''],{stdio:'pipe'});process.stdout.write(r.error?('ERR:'+(r.error.code||'unknown')):'OK')" 2>/dev/null) || PROBE="NODE_FAIL"
  if [ "$PROBE" != "OK" ]; then
    echo "ENV_FAIL: 本机现在跑不了门禁（探针=${PROBE}）——这是环境问题，不是代码或测试的问题。" >&2
    if [ "$PROBE" = "ERR:EPERM" ]; then
      echo "        受限沙箱禁止子进程开命名管道（spawn EPERM）；在 workspace-write 沙箱里请由调度器/宿主跑门禁，不要为此改测试。" >&2
    else
      echo "        子进程起不来（${PROBE}）；先修好运行时/PATH，别改测试绕过去。" >&2
    fi
    exit 78
  fi
fi

BASE_FILE="scripts/test-baseline.txt"

pack() {
  if command -v npm >/dev/null 2>&1; then
    npm pack --silent --pack-destination dist
    return
  fi

  # PNPM_CLI 由调度器给出；路径拼错时在这里就报清楚，别让 node 抛 MODULE_NOT_FOUND。
  local pnpm_cli="${PNPM_CLI:-}"
  if [ -n "$pnpm_cli" ] && [ ! -f "$pnpm_cli" ]; then
    echo "PNPM_CLI 指向不存在的文件：$pnpm_cli" >&2
    exit 1
  fi
  if [ -z "$pnpm_cli" ]; then
    echo "no packer available: install npm or set PNPM_CLI to pnpm.cjs" >&2
    exit 1
  fi
  node "$pnpm_cli" pack --pack-destination dist
}

echo "== lint =="
bash scripts/lint.sh

echo "== unit test =="
# 显式清单必须与 node --test 隐式发现同规则（递归扫 *.test.{js,mjs,cjs}，排除
# node_modules/.git/dist）。旧版是手写目录清单（src/ ci/ ci/trust/），每新增一个
# 测试目录就静默漏跑一批、只能靠下面的等价性守卫事后报警（issue #258 实测：
# ci/trust/ 的 5 个测试不在清单里，agent 自测全绿但门禁红）。清单从发现规则推导，
# 新目录自动入清单；等价性守卫保留为兜底（node 发现规则变了它会先响）。
TEST_FILES=$(find . \( -path ./node_modules -o -path ./.git -o -path ./dist \) -prune -o -type f \( -name '*.test.js' -o -name '*.test.mjs' -o -name '*.test.cjs' \) -print 2>/dev/null | sed 's|^\./||' | LC_ALL=C sort | tr '\n' ' ')
if [ -z "$TEST_FILES" ]; then
  echo "测试发现为空：显式清单没收集到任何 *.test.* 文件" >&2
  exit 1
fi
echo "running $TEST_FILES"
TEST_OUT=$(node --test --test-reporter=tap $TEST_FILES 2>&1 || true)
printf '%s\n' "$TEST_OUT"

# Node 22 默认输出 TAP（`# tests N`），Node 24 默认输出 spec（`ℹ tests N`）。两种都认。
CUR_TESTS=$(printf '%s\n' "$TEST_OUT" | sed -n -e 's/^# tests \([0-9][0-9]*\)$/\1/p' -e 's/^ℹ tests \([0-9][0-9]*\)$/\1/p' | tail -1)
CUR_FAIL=$(printf '%s\n' "$TEST_OUT" | sed -n -e 's/^# fail \([0-9][0-9]*\)$/\1/p' -e 's/^ℹ fail \([0-9][0-9]*\)$/\1/p' | tail -1)
if [ "${CUR_FAIL:-1}" != "0" ]; then
  echo "unit test 失败：fail=${CUR_FAIL:-unknown}" >&2
  exit 1
fi
if [ -z "${CUR_TESTS:-}" ]; then
  echo "无法解析测试数量（期望 TAP 的 '# tests N' 或 spec 的 'ℹ tests N'）" >&2
  exit 1
fi

# 等价性守卫：`npm test` 用的是 `node --test` 隐式发现，这里必须证明它和上面的
# 显式清单收集到同样多的测试。否则某天 ci/*.test.mjs 不再匹配发现规则时，
# npm test 会静默少跑一批而仍然全绿——门禁看不见的绿等于没跑。
IMPLICIT_TESTS=$(node --test 2>&1 | sed -n -e 's/^# tests \([0-9][0-9]*\)$/\1/p' -e 's/^ℹ tests \([0-9][0-9]*\)$/\1/p' | tail -1)
if [ "${IMPLICIT_TESTS:-}" != "$CUR_TESTS" ]; then
  echo "拒绝：隐式发现 ${IMPLICIT_TESTS:-无法解析} 不等于显式清单 $CUR_TESTS（npm test 会漏跑）" >&2
  exit 1
fi
echo "发现等价：隐式=显式=$CUR_TESTS"

CUR_ASSERTS=$(grep -ho 'assert\.' $TEST_FILES | wc -l | tr -d ' ')

# 文件集合指纹：计数相同不代表是同一批文件。删掉一个测试文件、再改名补一个，
# 总数不动、断言数不动，只比计数就会被静默换血。指纹一变就必须显式 --bless，
# 而 bless 是出现在 diff 里的动作，评审能看见。
# 排序必须钉死 locale：`sort` 受 LC_ALL/LANG 影响（ledger-cli 与 ledger. 在 en_US 下
# 顺序相反），同一个仓库在不同 shell 里会算出不同指纹、被误判成「测试文件集合变了」。
# 指纹是门禁的锚，它的输入不能依赖跑它的人是谁。
CUR_LIST=$TEST_FILES
CUR_FP=$(printf '%s' "$CUR_LIST" | sha256sum | cut -c1-16)

echo "== test guard =="
if [ ! -f "$BASE_FILE" ]; then
  echo "缺少 $BASE_FILE；首次建立基线请跑 bash scripts/verify.sh --bless" >&2
  exit 1
fi
BASE_TESTS=$(cut -d' ' -f1 "$BASE_FILE" | tr -d ' \r\n')
BASE_ASSERTS=$(cut -d' ' -f2 "$BASE_FILE" | tr -d ' \r\n')
BASE_FP=$(cut -d' ' -f3 "$BASE_FILE" | tr -d ' \r\n')

if [ "$BLESS" = "1" ]; then
  echo "$CUR_TESTS $CUR_ASSERTS $CUR_FP" > "$BASE_FILE"
  echo "基线已更新：tests=$CUR_TESTS asserts=$CUR_ASSERTS files=$CUR_FP"
else
  if [ -z "${BASE_FP:-}" ]; then
    echo "基线缺第三列（测试文件集合指纹）；跑 bash scripts/verify.sh --bless 建立" >&2
    exit 1
  fi
  if [ "$CUR_TESTS" -lt "$BASE_TESTS" ]; then
    echo "拒绝：测试数量从 $BASE_TESTS 降到 $CUR_TESTS（禁止删测试凑绿）" >&2
    exit 1
  fi
  if [ "$CUR_ASSERTS" -lt "$BASE_ASSERTS" ]; then
    echo "拒绝：断言数量从 $BASE_ASSERTS 降到 $CUR_ASSERTS（禁止删断言凑绿）" >&2
    exit 1
  fi
  if [ "$CUR_TESTS" -gt "$BASE_TESTS" ] || [ "$CUR_ASSERTS" -gt "$BASE_ASSERTS" ]; then
    echo "拒绝：测试/断言有新增但基线未更新（tests $BASE_TESTS→$CUR_TESTS, asserts $BASE_ASSERTS→$CUR_ASSERTS）" >&2
    echo "新增是好事，但必须同 PR 跑 bash scripts/verify.sh --bless 提交基线，否则新断言不在指纹保护范围内。" >&2
    exit 1
  fi
  if [ "$CUR_FP" != "$BASE_FP" ]; then
    echo "拒绝：测试文件集合变了（指纹 $BASE_FP → $CUR_FP），自增自减都不许静默通过" >&2
    echo "确属有意：同 PR 跑 bash scripts/verify.sh --bless 更新基线。" >&2
    exit 1
  fi
  echo "基线持平：tests=$CUR_TESTS asserts=$CUR_ASSERTS files=$CUR_FP"
fi

echo "== assert guard =="
if [ "$BLESS" = "1" ]; then
  node scripts/assert-guard.mjs --bless
else
  node scripts/assert-guard.mjs
fi

echo "== build =="
rm -rf dist
node scripts/build.js

echo "== pack =="
pack

echo "== verify: OK =="

# 验收裁决行：verdict:strict 的工单要求 `### 验收命令` 打印 `VERDICT: PASS`，
# 而本脚本就是标准验收命令（prompts/templates/issue.md）。改动后这一行缺失会让
# 所有「bash scripts/verify.sh + verdict:strict」的单子在验收阶段被判 unknown。
echo "VERDICT: PASS"
