#!/usr/bin/env node
/**
 * state/eval/run-eval.mjs —— CODE 侧评测回路跑批脚本
 *
 * 遍历 state/eval/tasks/*.md，提取「验收命令」逐条执行（工作区根为 cwd，超时 300s），
 * 记录 exit code + 输出摘要到 state/eval/results/<YYYYMMDD-HHMMSS>.json；与 results/ 里
 * 上一次结果比对，输出「两次一致/不一致」。自身恒 exit 0（有任务 FAIL 也 exit 0，
 * verdict 在报告里）——评测脚本自己不该成为新的红点。
 *
 * 与 DSH 侧 run-eval.py 语义一致；差异：时间戳到秒（两遍跑批可能落在同一分钟，
 * 分钟粒度会互相覆盖，比对就失效了）；执行走 bash -lc（与 dispatch.mjs 验收命令
 * 的执行口径一致，POSIX 测试命令如 `test -s` 才能跑）。
 *
 * 用法：node state/eval/run-eval.mjs   （在仓库根目录执行）
 */
import { readdirSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url)); // state/eval
const WS = join(HERE, '..', '..');                    // 仓库根
const TASKS = join(HERE, 'tasks');
const RESULTS = join(HERE, 'results');
const CMD_RE = /^- 验收命令: `(.+)`$/m;
const MAX_OUTPUT = 1200;
const TIMEOUT_MS = 300_000;

function loadTasks() {
  const tasks = [];
  for (const path of sortedReaddir(TASKS)) {
    if (!path.endsWith('.md')) continue;
    const text = readFileSync(join(TASKS, path), 'utf8');
    const m = CMD_RE.exec(text);
    const first = (text.split('\n')[0] || '').replace(/^#\s*/, '').trim();
    tasks.push({
      file: relative(WS, path).replace(/\\/g, '/'),
      title: first,
      cmd: m ? m[1] : null,
    });
  }
  return tasks;
}

function sortedReaddir(dir) {
  try {
    return readdirSync(dir).filter((n) => n.endsWith('.md')).sort();
  } catch {
    return [];
  }
}

function runOne(task) {
  let res;
  try {
    res = spawnSync('bash', ['-lc', task.cmd], {
      cwd: WS,
      encoding: 'utf8',
      timeout: TIMEOUT_MS,
      windowsHide: true,
    });
  } catch {
    res = { status: -1, stdout: '', stderr: 'spawn 异常' };
  }
  if (res.error && res.error.code === 'ENOENT') {
    // 没有 bash 的机器回落系统 shell（验收命令若全是 node 命令仍可跑）
    try {
      res = spawnSync(task.cmd, { cwd: WS, encoding: 'utf8', timeout: TIMEOUT_MS, shell: true, windowsHide: true });
    } catch {
      res = { status: -1, stdout: '', stderr: 'spawn 异常' };
    }
  }
  const output = `${res.stdout || ''}${res.stderr || ''}`.trim();
  return { cmd: task.cmd, exit: res.status == null ? -1 : res.status, output: output.slice(-MAX_OUTPUT) };
}

function previousResult() {
  let files = [];
  try {
    files = readdirSync(RESULTS).filter((n) => n.endsWith('.json')).sort();
  } catch {
    return null;
  }
  if (files.length === 0) return null;
  try {
    return JSON.parse(readFileSync(join(RESULTS, files[files.length - 1]), 'utf8'));
  } catch {
    return null;
  }
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function main() {
  mkdirSync(RESULTS, { recursive: true });
  const tasks = loadTasks();
  if (tasks.length === 0) {
    console.log('tasks/ 下无任务文件，跑批无对象');
    return 0;
  }

  const results = {};
  for (const t of tasks) results[t.file] = runOne(t);
  const prev = previousResult();
  const allPass = Object.values(results).every((r) => r.exit === 0);

  const regressions = [], added = [], removed = [], changed = [];
  let consistent = true;
  if (prev && prev.tasks) {
    for (const [name, r] of Object.entries(results)) {
      if (!(name in prev.tasks)) added.push(name);
      else if (prev.tasks[name].exit !== r.exit) {
        changed.push(name);
        if (prev.tasks[name].exit === 0 && r.exit !== 0) regressions.push(name);
      }
    }
    for (const name of Object.keys(prev.tasks)) {
      if (!(name in results)) removed.push(name);
    }
    consistent = added.length === 0 && removed.length === 0 && changed.length === 0;
  }

  const record = {
    run_at: stamp(),
    workspace: WS,
    tasks: results,
    verdict: {
      all_pass: allPass,
      consistent_with_prev: consistent,
      regressions,
      added_vs_prev: added,
      removed_vs_prev: removed,
      changed_vs_prev: changed,
      has_prev: prev != null,
    },
  };
  const outPath = join(RESULTS, `${record.run_at}.json`);
  writeFileSync(outPath, JSON.stringify(record, null, 2), 'utf8');

  console.log(`跑批 ${record.run_at}（${tasks.length} 个任务）`);
  for (const t of tasks) {
    const r = results[t.file];
    const mark = r.exit === 0 ? 'PASS' : `FAIL(exit=${r.exit})`;
    console.log(`  ${mark}  ${t.file}  ${t.cmd}`);
  }
  if (!prev) {
    console.log('比对: 无上次结果，本次为基线');
  } else if (consistent) {
    console.log('比对: 两次一致' + (allPass ? '' : '（但本轮有 FAIL，见上）'));
  } else {
    console.log('比对: 两次不一致');
    if (regressions.length) console.log(`  回归（基线 PASS→本轮 FAIL）: ${regressions.join(', ')}`);
    if (added.length) console.log(`  新增任务: ${added.join(', ')}`);
    if (removed.length) console.log(`  消失任务: ${removed.join(', ')}`);
    if (changed.length) console.log(`  exit 变化: ${changed.join(', ')}`);
  }
  console.log(`报告: ${relative(WS, outPath).replace(/\\/g, '/')}`);
  console.log(`verdict: ${allPass ? 'ALL_PASS' : 'HAS_FAIL'}, ${consistent ? '一致' : '不一致'}`);
  return 0;
}

process.exit(main());
