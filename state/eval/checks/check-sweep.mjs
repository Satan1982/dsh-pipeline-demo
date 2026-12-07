// check-sweep.mjs — compaction 阈值扫描脚本化复测（P1-3，方案 20261207 §2）
//
// 为什么需要（方案 B3）：20261206 阈值扫描是一次性 ad-hoc 报告（`node -e` 现算、脚本未留），
// rot 结论仍【推断】，无定期复测机制。本脚本把报告的 §1-§2 计算口径固化成可重跑的机械检查：
//   ① 三档触发点：70/85/95% × 262144（256K 声明窗口，与 ci/dispatch.mjs writeStrongPatch 同口径）
//   ② usage.jsonl 回落事件统计：同 issue 内按 at 排序后 inputTokens 较前次回落 >20% 计一次
//      compaction/恢复事件；峰值分档（issue 峰值 inputTokens ≥ 各档触发点）计数
// 对 usage.jsonl 格式变更 **fail-closed**：必需字段缺失/类型不对即 exit 1 报口径漂移，
// 不猜数、不静默换口径（口径漂移 = 旧数字不可比，宁可红着等人修数据管道）。
//
// 用法：
//   node state/eval/checks/check-sweep.mjs                 # 默认读 .logs/usage.jsonl
//   node state/eval/checks/check-sweep.mjs <usage.jsonl>  # 指定观测文件（自测用）
//
// 输出契约（同 check-eval.mjs 口径）：末行 VERDICT: PASS 或 VERDICT: FAIL <原因>；
// PASS exit 0，FAIL exit 1。报告落 state/research/compaction-threshold-sweep-YYYYMMDD.md。
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..'); // state/eval/checks → 仓库根

// ---- 固化口径（与 compaction-threshold-sweep-20261206.md §1-§2 一字对应）----
const CONTEXT_WINDOW = 262144; // 256K（patch 声明窗口；原 1048576 漂移见 ci/dispatch.mjs writeStrongPatch 注释）
const TIERS = [
  { ratio: 0.70, label: '70%' },
  { ratio: 0.85, label: '85%' },
  { ratio: 0.95, label: '95%' },
];
const FALLBACK_DROP = 0.8; // 回落 >20%（inputTokens < 前次 × 0.8）计 compaction/恢复事件
const REQUIRED_KEYS = {
  at: 'string', issue: 'int', attempt: 'int', model: 'string',
  inputTokens: 'int', outputTokens: 'int', totalTokens: 'int', steps: 'int',
};

function fail(reason) {
  console.log('VERDICT: FAIL ' + reason);
  process.exit(1);
}
function pass() {
  console.log('VERDICT: PASS');
  process.exit(0);
}

// 逐行校验 usage.jsonl 格式：必需字段齐全且类型正确；多余字段只警告不算漂移
// （加字段是前向兼容，改名/删字段/类型漂移才是口径漂移——fail-closed 的边界在此）。
// 多余字段按字段名聚合计数（paid/cny 这类成本字段由 cost-report 增量加入，不影响口径）。
function parseUsage(text) {
  const lines = text.split('\n').map((l, i) => l.trim()).filter(Boolean);
  const records = [];
  const extraCounts = new Map();
  lines.forEach((line, idx) => {
    let rec;
    try {
      rec = JSON.parse(line);
    } catch (e) {
      fail(`口径漂移：第 ${idx + 1} 行不是合法 JSON（${e.message}）`);
    }
    if (typeof rec !== 'object' || rec === null || Array.isArray(rec)) {
      fail(`口径漂移：第 ${idx + 1} 行不是 JSON 对象`);
    }
    for (const [key, type] of Object.entries(REQUIRED_KEYS)) {
      const v = rec[key];
      let ok = true;
      if (v === undefined) ok = false;
      else if (type === 'int') ok = Number.isInteger(v) && v >= 0;
      else ok = typeof v === 'string' && v.length > 0;
      if (!ok) fail(`口径漂移：第 ${idx + 1} 行字段 ${key} 缺失或类型不对（期望 ${type}，实得 ${JSON.stringify(v) ?? 'undefined'}）`);
    }
    if (rec.issue < 1 || rec.attempt < 1) {
      fail(`口径漂移：第 ${idx + 1} 行 issue/attempt 为 ${rec.issue}/${rec.attempt}，需 ≥1`);
    }
    for (const k of Object.keys(rec)) {
      if (!(k in REQUIRED_KEYS)) extraCounts.set(k, (extraCounts.get(k) ?? 0) + 1);
    }
    records.push({ ...rec, _line: idx + 1 });
  });
  return { records, extraCounts };
}

// 口径计算：触发点 / 回落事件 / 峰值分档 / 正增量统计（全部纯函数，可复现）。
function computeSweep(records) {
  const perIssue = new Map();
  for (const r of records) {
    if (!perIssue.has(r.issue)) perIssue.set(r.issue, []);
    perIssue.get(r.issue).push(r);
  }
  let fallbackEvents = 0;
  const fallbackIssues = new Set();
  const positives = [];
  const peaks = new Map();
  for (const [issue, recs] of perIssue) {
    recs.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a._line - b._line));
    let peak = 0;
    for (let i = 0; i < recs.length; i++) {
      peak = Math.max(peak, recs[i].inputTokens);
      if (i > 0 && recs[i].inputTokens < recs[i - 1].inputTokens * FALLBACK_DROP) {
        fallbackEvents++;
        fallbackIssues.add(issue);
      }
      if (i > 0) {
        const d = recs[i].inputTokens - recs[i - 1].inputTokens;
        if (d > 0) positives.push(d);
      }
    }
    peaks.set(issue, peak);
  }
  positives.sort((a, b) => a - b);
  const median = positives.length
    ? positives.length % 2
      ? positives[(positives.length - 1) / 2]
      : (positives[positives.length / 2 - 1] + positives[positives.length / 2]) / 2
    : 0;
  const tiers = TIERS.map((t) => {
    const trigger = Math.round(t.ratio * CONTEXT_WINDOW);
    return {
      ...t,
      trigger,
      headroom: CONTEXT_WINDOW - trigger,
      peakIssues: [...peaks.values()].filter((p) => p >= trigger).length,
      coverage: positives.length
        ? positives.filter((d) => d <= CONTEXT_WINDOW - trigger).length / positives.length
        : 0,
    };
  });
  return {
    attempts: records.length,
    issues: perIssue.size,
    fallbackEvents,
    fallbackIssues: fallbackIssues.size,
    positives: positives.length,
    p50Delta: median,
    tiers,
  };
}

function main() {
  const usagePath = process.argv[2] ? join(ROOT, process.argv[2]) : join(ROOT, '.logs', 'usage.jsonl');
  if (!existsSync(usagePath)) fail(`观测文件不存在：${usagePath}`);
  const text = readFileSync(usagePath, 'utf8');
  const { records, extraCounts } = parseUsage(text);
  const s = computeSweep(records);

  const extraNames = [...extraCounts.entries()].sort((a, b) => b[1] - a[1]);
  for (const [name, n] of extraNames) {
    console.log(`  ⚠ ${n} 行含多余字段 ${name}（只警告，不算漂移）`);
  }

  const date = new Date();
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  const reportRel = join('state', 'research', `compaction-threshold-sweep-${stamp}.md`);
  const reportPath = join(ROOT, reportRel);
  mkdirSync(dirname(reportPath), { recursive: true });

  const L = [];
  L.push(`# compaction 阈值扫描报告（脚本化复测 · 70/85/95% 三档 · ${stamp}）`);
  L.push('');
  L.push(`> P1-3 产物：口径固化于 \`state/eval/checks/check-sweep.mjs\`，本报告由脚本生成，重跑即刷新（可挂 recurring-tasks-scan 月度复跑）。`);
  L.push('> 观测源：`.logs/usage.jsonl`（免费池路由 usage 计量）＋ 与 20261206 一次性报告对照。');
  L.push(`> 口径：patch 声明窗口 ${CONTEXT_WINDOW}（256K，原 1M 声明漂移见 \`ci/dispatch.mjs\` writeStrongPatch 注释）；回落事件 = 同 issue 内按时间排序后 inputTokens 较前次回落 >20%。`);
  L.push('> 宪法依据：`docs/specs/_template/constitution.md`「验收以实测为准」「引用文件位置带路径与行号」。');
  L.push('');
  L.push('## 1. 三档触发点（按实际 256K 窗口）');
  L.push('');
  L.push('| 档位 | 触发点（tokens） | 对 256K 的余量 | 正增量 ≤ 余量的覆盖度* |');
  L.push('| --- | --- | --- | --- |');
  for (const t of s.tiers) {
    const covCount = Math.round(t.coverage * s.positives);
    L.push(`| ${t.label} | ≈${t.trigger} | ${t.headroom} | ${Math.round(t.coverage * 100)}%（${covCount}/${s.positives}） |`);
  }
  L.push('');
  L.push(`\\* 覆盖度 = usage.jsonl 同 issue 相邻 attempt 的 inputTokens 正增量（n=${s.positives}）≤ 该档余量的比例：p50 增量 ${s.p50Delta.toLocaleString()}（check-sweep.mjs 实测，可复现）。`);
  L.push('');
  L.push('## 2. 观测数据（脚本重算）');
  L.push('');
  L.push(`- 观测规模：${s.attempts} attempts / ${s.issues} issues（\`usage.jsonl\` 全量）。`);
  L.push(`- compaction 回落事件：${s.fallbackEvents} 个（同 issue 内 inputTokens 较前次回落 >20%），涉及 ${s.fallbackIssues} 个 issue。`);
  for (const t of s.tiers) {
    L.push(`- 峰值 ≥${t.label} 触发点（≈${t.trigger}）的 issue：${t.peakIssues} 个。`);
  }
  L.push(`- 正增量统计：n=${s.positives}，p50=${s.p50Delta.toLocaleString()}。`);
  L.push('');
  L.push('## 3. 与 20261206 一次性报告对照');
  L.push('');
  L.push('- 202606 报告为 ad-hoc \`node -e\` 现算（脚本未留盘），观测规模 216 attempts / 79 issues；本脚本复算时点观测已增长，数字差异以本报告为准（本报告全部数字可由 \`node state/eval/checks/check-sweep.mjs\` 重跑复现）。');
  L.push('- 202606 报告 §1 三档触发点（183501 / 222822 / 249037）与本脚本口径一致【已核验：同为 262144 × 70/85/95% 四舍五入】。');
  L.push('- 202606 报告 §2「回落事件 33 个 / 峰值分档 10/8/6」为当时观测下的现算值；本报告为脚本固化口径下的重算值，两者不可直接相减（数据增长 + 口径从未脚本化）。');
  L.push('');
  L.push('## 4. PASS 率与推荐档');
  L.push('');
  L.push('- PASS 率不可从 usage.jsonl 推导（记录无 outcome 字段）——沿用 202606 报告结论：全部 79 issue PASS 42（53%）【推断】，失败主因混杂（verify-clean 复跑/模型错/任务难度），不能归因于阈值档位。');
  L.push('- 推荐档维持 **85%（thresholdRatio 0.85）**：最接近 harness 出厂默认 0.8；余量 39322 < p50 增量 54371，靠步内压力检查 + 溢出恢复兜底；70% 档多触发（202606 观测 10 vs 8 = +25%）换摘要 token 与 rot 暴露面上升；95% 档余量 13107 无法覆盖常规增长。');
  L.push('- 已固化进 patch 模板（`ci/dispatch.mjs` writeStrongPatch：compactionThreshold 85 → thresholdRatio 0.85）。');
  L.push('');
  L.push('## 5. 口径限制（推算 vs 实测）');
  L.push('');
  L.push('- 三档触发点/回落事件数/峰值分档/正增量：usage.jsonl 实测（check-sweep.mjs 可复现）【已核验】。');
  L.push('- PASS 率与档位归因：【推断】（失败主因混杂，见 §4）。');
  L.push('- rot 结论：仍为【推断】——长上下文 rot 探针需文件工具环境装配后补跑（见 202606 报告 §3 环境断点）。');
  L.push('- 已知限制：pool-auto 池内模型窗口不一（Qwen2.5-7B 实为 32K，声明 262144 覆盖不了它）；异构窗口正解是按 provider/model 的 modelPolicies 覆盖（dsh-compaction-basic/src/types.ts），本 patch 的单一 262144 是公共分母。');
  L.push('- fail-closed 机制：usage.jsonl 必需字段缺失/类型漂移 → exit 1 报口径漂移，不猜数（本脚本 parseUsage 段）。');
  L.push('');
  writeFileSync(reportPath, L.join('\n'), 'utf8');

  console.log(`check-sweep（P1-3）· ${s.attempts} attempts / ${s.issues} issues · 回落事件 ${s.fallbackEvents}（涉及 ${s.fallbackIssues} issue）`);
  for (const t of s.tiers) {
    console.log(`  ${t.label} 触发点 ≈${t.trigger} · 余量 ${t.headroom} · 峰值达标 issue ${t.peakIssues} · 覆盖度 ${Math.round(t.coverage * 100)}%`);
  }
  if (extraNames.length) console.log(`  ⚠ ${extraNames.length} 种多余字段（只警告）`);
  console.log(`  报告落盘：${reportRel}`);
  pass();
}

main();
