#!/usr/bin/env node
/**
 * state/eval/prune-results.mjs —— 评测报告清理（state/eval/results/ 按保留窗口自动回收）。
 *
 * 背景：run-eval.mjs 每次跑批落一个 <YYYYMMDD-HHMMSS>.json 到 results/，目录无限累积。
 * 本脚本按保留窗口清理，规则（与 issue #268 验收标准一一对应）：
 *   - --keep N   在「可清理」报告里保留最近 N 份，其余删除；
 *   - 失败报告（verdict 非 ALL_PASS）永久保留，不进清理候选；
 *   - daily 报告（run_at 日期 == 今天）永久保留，不进清理候选；
 *   - --dry-run  只打印将删的文件，不真正删除；
 *   - 幂等：重复跑不重复删（可清理集只含当前真实存在的文件）。
 *
 * 用法（在仓库根目录）：
 *   node state/eval/prune-results.mjs                 # 默认 keep=10
 *   node state/eval/prune-results.mjs --keep 5
 *   node state/eval/prune-results.mjs --keep 5 --dry-run
 *
 * 退出码：0（正常，包括 dry-run）；参数错误 / 读取异常时非 0。
 */
import { readdirSync, readFileSync, unlinkSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url)); // state/eval
export const RESULTS_DIR = join(HERE, 'results');
export const DEFAULT_KEEP = 10;

/** run_at 前 8 位是日期（YYYYMMDD）。解析不了按「非 daily」处理（不进保护）。 */
export function dayOf(runAt) {
  const m = /^(\d{8})-/.exec(runAt ?? '');
  return m ? m[1] : null;
}

/** daily：run_at 的日期 == today（YYYYMMDD）。缺 today 用本地当前日期。 */
export function isDaily(report, today = todayStamp()) {
  const d = dayOf(report?.run_at);
  return d != null && d === today;
}

/** 失败报告：verdict 非 ALL_PASS。以结构化字段 all_pass 为准；缺失按通过处理。 */
export function isFailed(report) {
  return report?.verdict != null && report?.verdict?.all_pass === false;
}

function todayStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

/**
 * 读取 results/ 下的全部 json 报告并解析成 { name, runAt, report }。
 * 解析失败的 json 文件仍列出（name + runAt 用文件名兜底），不抛异常。
 */
export function listReports(dir = RESULTS_DIR) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    let report = null;
    try {
      report = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    } catch {
      report = null; // 坏文件照常入列，保留窗口照删
    }
    const runAt = report?.run_at ?? name.replace(/\.json$/, '');
    out.push({ name, runAt, report });
  }
  return out;
}

/**
 * 计算清理计划：哪些文件该删。
 * @param {Array<{name, runAt, report}>} reports
 * @param {number} keep         保留最近 N 份
 * @param {string} [today]      今天日期（YYYYMMDD），默认真实今天
 * @returns {{toDelete: string[], kept: string[], protected: string[]}}
 */
export function planPrune(reports, keep, today = todayStamp()) {
  const protectedSet = new Set();
  const candidates = [];
  for (const r of reports) {
    if (isFailed(r.report) || isDaily(r.report, today)) protectedSet.add(r.name);
    else candidates.push(r);
  }
  // 候选按 run_at 降序（新的在前），保留前 keep 个，其余删。
  candidates.sort((a, b) => (a.runAt < b.runAt ? 1 : a.runAt > b.runAt ? -1 : 0));
  const kept = candidates.slice(0, keep).map((r) => r.name);
  const toDelete = candidates.slice(keep).map((r) => r.name);
  return { toDelete, kept, protected: [...protectedSet].sort() };
}

/** 真正删除一组文件；返回删掉的数量。 */
export function deleteFiles(dir, names) {
  let n = 0;
  for (const name of names) {
    try {
      unlinkSync(join(dir, name));
      n += 1;
    } catch {
      // 文件已被别处删掉：幂等下静默跳过，不视为失败
    }
  }
  return n;
}

function parseArgs(argv) {
  let keep = DEFAULT_KEEP;
  let dryRun = false;
  const rest = argv.slice();
  while (rest.length) {
    const a = rest.shift();
    if (a === '--keep') {
      const raw = rest.shift();
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0) return { error: `--keep 需要非负整数，收到: ${raw}` };
      keep = n;
    } else if (a === '--dry-run') {
      dryRun = true;
    } else {
      return { error: `未知参数: ${a}` };
    }
  }
  return { keep, dryRun };
}

function main(argv = process.argv.slice(2)) {
  const opt = parseArgs(argv);
  if (opt.error) {
    console.error(`prune-results: ${opt.error}`);
    return 2;
  }
  mkdirSync(RESULTS_DIR, { recursive: true });
  const reports = listReports(RESULTS_DIR);
  const plan = planPrune(reports, opt.keep);

  console.log(`prune-results: results/ 共 ${reports.length} 份，保留最近 ${opt.keep} 份`
    + `（保护 ${plan.protected.length} 份失败/daily，可删 ${plan.toDelete.length} 份）`);
  if (plan.protected.length) {
    console.log(`  保护: ${plan.protected.join(', ')}`);
  }
  for (const name of plan.toDelete) {
    console.log(`  ${opt.dryRun ? '将删' : '删除'} ${name}`);
  }
  if (!opt.dryRun) {
    const n = deleteFiles(RESULTS_DIR, plan.toDelete);
    console.log(`prune-results: 已删 ${n} 份`);
  } else {
    console.log('prune-results: dry-run，未实际删除');
  }
  return 0;
}

if (process.argv[1] && pathBasename(process.argv[1]) === 'prune-results.mjs') {
  process.exit(main());
}

function pathBasename(p) {
  return String(p).split(/[\\/]/).pop();
}
