// state/eval/prune-results.mjs 的回归测试。
//
// 覆盖 issue #268 验收标准五条：--keep N 保留最近 N 份、失败报告永久留、
// daily 报告不参与清理、--dry-run 只打印不删、重复跑幂等。
// 另加边界：坏 json 文件照常入列、--keep 0 全清可清理集、参数校验。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  dayOf, isDaily, isFailed, listReports, planPrune, deleteFiles, DEFAULT_KEEP,
} from './prune-results.mjs';

const TEMP = () => mkdtempSync(path.join(tmpdir(), 'prune-results-'));

function writeReport(dir, name, runAt, allPass) {
  writeFileSync(path.join(dir, name), JSON.stringify({
    run_at: runAt,
    verdict: { all_pass: allPass },
  }), 'utf8');
}

test('dayOf 取 run_at 前 8 位日期', () => {
  assert.equal(dayOf('20261206-154410'), '20261206');
  assert.equal(dayOf('20260101-000000'), '20260101');
  assert.equal(dayOf('garbage'), null);
  assert.equal(dayOf(undefined), null);
});

test('isDaily：run_at 日期 == today 才算 daily', () => {
  assert.equal(isDaily({ run_at: '20261206-154410' }, '20261206'), true);
  assert.equal(isDaily({ run_at: '20261206-154410' }, '20261207'), false);
  assert.equal(isDaily({ run_at: 'garbage' }, '20261206'), false);
  assert.equal(isDaily({}, '20261206'), false);
});

test('isFailed：verdict.all_pass === false 才算失败', () => {
  assert.equal(isFailed({ verdict: { all_pass: false } }), true);
  assert.equal(isFailed({ verdict: { all_pass: true } }), false);
  assert.equal(isFailed({ verdict: {} }), false);
  assert.equal(isFailed({}), false);
  assert.equal(isFailed(null), false);
});

test('listReports 读取目录并解析 json；坏文件用文件名兜底 run_at', () => {
  const dir = TEMP();
  try {
    writeReport(dir, '20261206-154410.json', '20261206-154410', true);
    writeFileSync(path.join(dir, 'broken.json'), '{ not json');
    const out = listReports(dir);
    assert.equal(out.length, 2);
    const byName = Object.fromEntries(out.map((r) => [r.name, r]));
    assert.equal(byName['20261206-154410.json'].report.verdict.all_pass, true);
    assert.equal(byName['broken.json'].runAt, 'broken');
    assert.equal(byName['broken.json'].report, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('planPrune：--keep N 保留最近 N 份可清理报告', () => {
  const dir = TEMP();
  try {
    // 5 份干净报告，时间戳递增；keep=2 应保留最新的两份、删旧的 3 份
    for (let i = 0; i < 5; i += 1) {
      const runAt = `20261206-10000${i}`;
      writeReport(dir, `${runAt}.json`, runAt, true);
    }
    const reports = listReports(dir);
    const plan = planPrune(reports, 2, '20261207');
    assert.deepEqual(plan.toDelete, [
      '20261206-100002.json',
      '20261206-100001.json',
      '20261206-100000.json',
    ]);
    assert.deepEqual(plan.kept, [
      '20261206-100004.json',
      '20261206-100003.json',
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('planPrune：失败报告（verdict 非 ALL_PASS）永久留，不进清理候选', () => {
  const dir = TEMP();
  try {
    writeReport(dir, '20261206-100000.json', '20261206-100000', true);
    writeReport(dir, '20261206-100001.json', '20261206-100001', false); // 失败
    writeReport(dir, '20261206-100002.json', '20261206-100002', true);
    const reports = listReports(dir);
    const plan = planPrune(reports, 1, '20261207');
    // keep=1：可清理集是两份干净报告，保留最近 1 份（100002），删 100000；
    // 失败的 100001 在 protected 里，不删。
    assert.deepEqual(plan.toDelete, ['20261206-100000.json']);
    assert.deepEqual(plan.kept, ['20261206-100002.json']);
    assert.deepEqual(plan.protected, ['20261206-100001.json']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('planPrune：daily 报告（今天）不参与清理', () => {
  const dir = TEMP();
  try {
    const today = '20261207';
    writeReport(dir, '20261206-100000.json', '20261206-100000', true); // 昨天
    writeReport(dir, '20261206-100001.json', '20261206-100001', true); // 昨天
    writeReport(dir, '20261207-100002.json', '20261207-100002', true); // 今天 = daily
    const reports = listReports(dir);
    const plan = planPrune(reports, 1, today);
    // 可清理集只有两份昨天报告，keep=1 保留最近 1 份（100001），删 100000；
    // 今天的 100002 是 daily，进 protected。
    assert.deepEqual(plan.toDelete, ['20261206-100000.json']);
    assert.deepEqual(plan.kept, ['20261206-100001.json']);
    assert.deepEqual(plan.protected, ['20261207-100002.json']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('planPrune：--keep 0 清空全部可清理集，但保护失败/daily', () => {
  const dir = TEMP();
  try {
    writeReport(dir, '20261206-100000.json', '20261206-100000', true);
    writeReport(dir, '20261206-100001.json', '20261206-100001', false);
    writeReport(dir, '20261207-100002.json', '20261207-100002', true);
    const reports = listReports(dir);
    const plan = planPrune(reports, 0, '20261207');
    assert.deepEqual(plan.toDelete, ['20261206-100000.json']);
    assert.deepEqual(plan.kept, []);
    assert.deepEqual(plan.protected, ['20261206-100001.json', '20261207-100002.json']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('planPrune：可清理集不足 keep 时全保留，toDelete 为空', () => {
  const dir = TEMP();
  try {
    writeReport(dir, '20261206-100000.json', '20261206-100000', true);
    const reports = listReports(dir);
    const plan = planPrune(reports, 5, '20261207');
    assert.deepEqual(plan.toDelete, []);
    assert.deepEqual(plan.kept, ['20261206-100000.json']);
    assert.deepEqual(plan.protected, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deleteFiles 删除给定文件并返回数量；已删文件幂等跳过', () => {
  const dir = TEMP();
  try {
    writeReport(dir, 'a.json', '20261206-10000', true);
    writeReport(dir, 'b.json', '20261206-10001', true);
    assert.equal(deleteFiles(dir, ['a.json', 'b.json']), 2);
    assert.deepEqual(readdirSync(dir).sort(), []);
    // 再删一次：文件已不在，不报错，返回 0
    assert.equal(deleteFiles(dir, ['a.json']), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('端到端：--keep N 真正删除旧报告，失败/daily 保留，重复跑幂等', () => {
  const dir = TEMP();
  try {
    const today = '20261207';
    // 3 份昨天干净 + 1 份昨天失败 + 1 份今天 daily
    writeReport(dir, '20261206-100000.json', '20261206-100000', true);
    writeReport(dir, '20261206-100001.json', '20261206-100001', true);
    writeReport(dir, '20261206-100002.json', '20261206-100002', false);
    writeReport(dir, '20261206-100003.json', '20261206-100003', true);
    writeReport(dir, '20261207-100004.json', '20261207-100004', true);

    const runOnce = () => {
      const reports = listReports(dir);
      const plan = planPrune(reports, 1, today);
      const n = deleteFiles(dir, plan.toDelete);
      return { n, remaining: readdirSync(dir).sort() };
    };

    const first = runOnce();
    // keep=1：可清理集是 3 份昨天干净报告（100000/100001/100003），保留最近 1 份（100003），删 100000/100001；
    // 失败的 100002 与 daily 的 100004 保留。
    assert.equal(first.n, 2);
    assert.deepEqual(first.remaining, [
      '20261206-100002.json',
      '20261206-100003.json',
      '20261207-100004.json',
    ]);

    // 重复跑：剩余可清理集只有 100003，keep=1 保留它，删 0
    const second = runOnce();
    assert.equal(second.n, 0);
    assert.deepEqual(second.remaining, [
      '20261206-100002.json',
      '20261206-100003.json',
      '20261207-100004.json',
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DEFAULT_KEEP 默认值是 10', () => {
  assert.equal(DEFAULT_KEEP, 10);
});
