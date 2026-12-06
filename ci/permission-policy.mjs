// ci/permission-policy.mjs —— 权限分档（ask / auto / never）纯决策模块（方案 B，2026-12-06）。
//
// 输入 = 任务 lane（docs / standard / high-risk，与 ci/risk-lane.mjs 同口径）+ 风险标记列表；
// 输出 = { mode: 'ask'|'auto'|'never', reason }。
//
// 三档语义（人在线时「审批门=人本人」，见方案 B.2）：
//   - ask   ：写/破坏性操作前停下等人确认（high-risk lane 的默认档）。
//   - auto  ：低风险操作自动放行（lint/test/pack/文档/读文件；docs/standard lane）。
//   - never ：永不放行（rm -rf / git push / 读凭据 / 改门禁基线 / 改 verify.sh 自身）。
//
// 纯函数纪律：不读环境变量、不碰文件、不打日志。环境读取只发生在 modeFromEnv()
// （全模块唯一 impure seam），供 CLI/入口层调用，decide/decideOp 本身保持纯净。
// deny 列表（never）与 allow 列表（auto）刻意分离：命中 deny 优先于一切，
// 不因 lane 宽松（docs）或 mode 宽松（auto）而放行——凭据读取在任何档下都不过 never 之外。
//
// 决策顺序（fail-closed）：
//   1. 命中 never deny 列表 → never（最高优先，deny 压倒 allow）；
//   2. 出现未知风险标记 → ask（看不懂的标记宁可停下问人，不自动放行）；
//   3. lane=high-risk（未知/缺失 lane 也按 high-risk，与 parseLane 同口径）或命中 ask 列表 → ask；
//   4. 其余 → auto。

import { argv, stdout, exit } from 'node:process';
import { pathToFileURL } from 'node:url';

// 合法档位（顺序即文档顺序）。
export const PERMISSION_MODES = Object.freeze(['ask', 'auto', 'never']);

// never deny 列表：永不放行的操作类别（与 allow 列表分离，方案 B.2）。
export const NEVER_OPS = Object.freeze(new Set([
  'creds-read',        // 读凭据（~/.dsh/.credentials.yaml 等）
  'secrets-read',      // creds-read 的别名，同义同档
  'rm-rf',             // 递归强删
  'git-push',          // 推远端
  'gate-baseline',    // 改门禁基线（verify.sh --bless 类）
  'verify-self-edit',  // 改 verify.sh 自身
]));

// ask 列表：写/破坏性操作，需人确认。
export const ASK_OPS = Object.freeze(new Set(['write', 'destructive']));

// auto allow 列表：低风险操作，机械放行。
export const ALLOW_OPS = Object.freeze(new Set(['read-file', 'lint', 'test', 'pack', 'docs']));

const KNOWN_OPS = Object.freeze(new Set([...NEVER_OPS, ...ASK_OPS, ...ALLOW_OPS]));

const normFlag = (f) => String(f ?? '').trim().toLowerCase();

// lane 归一：docs/standard 照收，其余（含缺失/写错/冲突结果）一律 high-risk（fail-closed，
// 与 ci/risk-lane.mjs parseLane 同口径——权限层不重复造第二套 lane 语义）。
export function normalizeLane(lane) {
  const l = String(lane ?? '').trim().toLowerCase();
  return l === 'docs' || l === 'standard' ? l : 'high-risk';
}

// 主决策：lane + 风险标记 → 权限档 + 理由。纯函数。
export function decide(lane, riskFlags = []) {
  const laneName = normalizeLane(lane);
  const flags = [...new Set((Array.isArray(riskFlags) ? riskFlags : []).map(normFlag).filter(Boolean))];

  // 1) deny 优先：命中 never 列表 → never，不看 lane 有多宽松。
  const denied = flags.filter((f) => NEVER_OPS.has(f));
  if (denied.length > 0) {
    return { mode: 'never', reason: `命中 never deny 列表：${denied.join('、')}（deny 压倒 allow）` };
  }

  // 2) 未知标记 fail-closed：宁可停下问人，不自动放行看不懂的东西。
  const unknown = flags.filter((f) => !KNOWN_OPS.has(f));
  if (unknown.length > 0) {
    return { mode: 'ask', reason: `未知风险标记：${unknown.join('、')}（fail-closed：停下问人）` };
  }

  // 3) high-risk lane（未知/缺失 lane 在此归一为 high-risk）/ 命中 ask 列表 → ask。
  const needAsk = flags.filter((f) => ASK_OPS.has(f));
  if (laneName === 'high-risk' || needAsk.length > 0) {
    const why = laneName === 'high-risk'
      ? (String(lane ?? '').trim() ? `lane=${laneName}` : 'lane 缺失/未知（fail-closed 按 high-risk）')
      : `风险标记 ${needAsk.join('、')}`;
    return { mode: 'ask', reason: `${why}：写/破坏性操作前停下等人确认` };
  }

  // 4) 其余 → auto。
  return { mode: 'auto', reason: `lane=${laneName}，低风险操作自动放行` };
}

// 操作级决策（方案 B.3 表里的 decide(op, mode)）：给定显式档 + 操作类别 → allow/deny/ask。
// 与 decide() 互补：decide 面向「任务派活」（lane→档），decideOp 面向「单步操作」（档→放行与否）。
export function decideOp(op, mode) {
  const o = normFlag(op);
  const m = normFlag(mode);
  if (!PERMISSION_MODES.includes(m)) {
    return { decision: 'ask', mode: m, reason: `未知权限档「${m ?? '(空)'}」（fail-closed：停下问人）` };
  }
  if (!KNOWN_OPS.has(o)) {
    return { decision: 'ask', mode: m, reason: `未知操作「${o || '(空)'}」（fail-closed：停下问人）` };
  }
  if (m === 'never' || NEVER_OPS.has(o)) {
    return { decision: 'deny', mode: m, reason: NEVER_OPS.has(o)
      ? `操作「${o}」在 never deny 列表：永不放行`
      : `档=never：一切操作不放行` };
  }
  if (m === 'ask' && ASK_OPS.has(o)) {
    return { decision: 'ask', mode: m, reason: `档=ask：操作「${o}」写前停下等人确认` };
  }
  return { decision: 'allow', mode: m, reason: `档=${m}：低风险操作「${o}」自动放行` };
}

// 运行时沙箱模式映射（2026-12-06 实测修正）：headless 运行时 sandbox-policy 插件直接读
// DSH_PERMISSION_MODE，合法值只有 read-only | workspace-write | danger-full-access
// （非法值 ValidationError → 整棵服务树 pending：working-directory/fs/工具全挂，
// eval-06/07 补跑失败即此根因）。内部三档是策略层语义，运行时档是执行层事实：
//   auto → workspace-write：生产常态，工作区内可写。
//   ask  → read-only：无人值守没有审批人，写操作「停下等人」退化为「不写」
//          （fail-closed；人在线的交互会话走审批门，不用本映射）。
//   never→ read-only：同执行层事实，策略层另加 never deny（凭据/基线/推送）。
export const RUNTIME_MODES = Object.freeze({ auto: 'workspace-write', ask: 'read-only', never: 'read-only' });

export function runtimeMode(mode) {
  const m = normFlag(mode);
  if (!PERMISSION_MODES.includes(m)) {
    throw new Error(`runtimeMode 收到非法内部档「${m ?? '(空)'}」（合法值：${PERMISSION_MODES.join(' / ')}）`);
  }
  return RUNTIME_MODES[m];
}

// 唯一 impure seam：读 DSH_PERMISSION_MODE（默认 auto，方案 B.3）。
// 非法值 fail-closed：抛错而不是静默回退——入口层据此 exit 1。
export function modeFromEnv(env = process.env) {
  const raw = String(env?.DSH_PERMISSION_MODE ?? '').trim().toLowerCase();
  if (raw === '') return 'auto';
  if (!PERMISSION_MODES.includes(raw)) {
    throw new Error(`DSH_PERMISSION_MODE 非法：${raw}（合法值：${PERMISSION_MODES.join(' / ')}）`);
  }
  return raw;
}

// CLI（人工核验用）：--lane <lane> [--risk op,op] 走任务级决策；--decide <op> 走操作级决策。
// 纯查询，不改任何状态。仅当本文件被直接执行（非被 import）时跑——单测 import 本模块
// 不能触发 CLI（否则 usageFail 会 exit 掉测试进程）。
const isDirectRun = argv[1] && import.meta.url === pathToFileURL(argv[1]).href;
if (isDirectRun) {
  const args = argv.slice(2);
  function usageFail() {
    stdout.write('用法: node ci/permission-policy.mjs --lane <docs|standard|high-risk> [--risk op,op]\n');
    stdout.write('      node ci/permission-policy.mjs --decide <op>\n');
    exit(2);
  }

  const laneIdx = args.indexOf('--lane');
  const decideIdx = args.indexOf('--decide');
  if ((laneIdx === -1) === (decideIdx === -1)) usageFail();

  if (laneIdx !== -1) {
    const lane = args[laneIdx + 1] ?? '';
    const riskIdx = args.indexOf('--risk');
    const riskFlags = riskIdx === -1 ? [] : String(args[riskIdx + 1] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const r = decide(lane, riskFlags);
    stdout.write(`${JSON.stringify(r)}\n`);
  } else {
    const op = args[decideIdx + 1] ?? '';
    if (!op) usageFail();
    let mode;
    try {
      mode = modeFromEnv();
    } catch (e) {
      stdout.write(`${JSON.stringify({ decision: 'deny', reason: e.message })}\n`);
      exit(1);
    }
    stdout.write(`${JSON.stringify(decideOp(op, mode))}\n`);
  }
}
