// doc-drift 回归测试（eval-21）：抽取规则（树状/散文/报告排除）+ 核验（行数漂移/--help flag/文件缺失）。
// 纯函数用内联文本；真实 docs 目录做一条集成断言（当前应零漂移——修 repo-map 后）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractAssertions, checkAssertions } from './doc-drift.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));

test('行数断言：树状图格式（名字与行数之间隔注释）', () => {
  const text = '│   ├── dispatch.mjs           # 常驻调度器主循环（3115 行）\n';
  const [a] = extractAssertions(text, 'repo-map.md');
  assert.equal(a.kind, 'lines');
  assert.equal(a.file, 'dispatch.mjs');
  assert.equal(a.claimed, 3115);
});

test('行数断言：散文反引号隔离（A 与 B（213 行）只安到 B，不错安到 A）', () => {
  const text = 'CODE 仓实存 `ci/worktree-audit.test.mjs` 与 `ci/permission-policy.test.mjs`（213 行）等\n';
  const got = extractAssertions(text, 'success-patterns.md');
  assert.deepEqual(got, [{ kind: 'lines', doc: 'success-patterns.md', line: 1, file: 'permission-policy.test.mjs', claimed: 213 }]);
});

test('行数断言：直写格式 a.mjs（100 行）', () => {
  const [a] = extractAssertions('调度器见 dispatch.mjs（653 行）。\n', 'x.md');
  assert.equal(a.file, 'dispatch.mjs');
  assert.equal(a.claimed, 653);
});

test('带日期报告整体排除（历史复盘叙述不抽）', () => {
  const text = '当时 dispatch.mjs（100 行）。\n';
  assert.deepEqual(extractAssertions(text, 'design-2026-10-21.md'), []);
  assert.deepEqual(extractAssertions(text, 'assessment-20261015.md'), []);
  assert.equal(extractAssertions(text, 'manual.md').length, 1);
});

test('命令调用：node ci/x.mjs --flag 抽取', () => {
  const [a] = extractAssertions('node ci/dispatch.mjs --ensure      # 常驻\n', 'manual.md');
  assert.equal(a.kind, 'cmd');
  assert.equal(a.file, 'ci/dispatch.mjs');
  assert.equal(a.flags, '--ensure');
});

test('核验：行数漂移被抓（claimed≠实测）', () => {
  const findings = checkAssertions([{ kind: 'lines', doc: 'x.md', line: 1, file: 'ci/dispatch.mjs', claimed: 1 }]);
  assert.equal(findings.length, 1);
  assert.ok(Number.isInteger(findings[0].actual) && findings[0].actual > 3000 && findings[0].actual !== 1);
});

test('核验：--help 缺 flag 被抓（真实 dispatch.mjs 无 --zzz）', () => {
  const findings = checkAssertions([{ kind: 'cmd', doc: 'x.md', line: 1, file: 'ci/dispatch.mjs', flags: '--zzz --help' }]);
  assert.equal(findings.length, 1);
  assert.ok(findings[0].actual.includes('--zzz'));
});

test('核验：文件缺失被抓', () => {
  const findings = checkAssertions([
    { kind: 'lines', doc: 'x.md', line: 1, file: 'ci/no-such-file.mjs', claimed: 10 },
    { kind: 'cmd', doc: 'x.md', line: 2, file: 'ci/no-such-file.mjs', flags: '--help' },
  ]);
  assert.equal(findings.length, 2);
  assert.ok(findings.every((f) => f.actual === '文件不存在'));
});

test('核验：真实 docs 目录零漂移（repo-map 修后集成断言）', () => {
  const docsDir = join(HERE, '..', 'docs');
  const files = readdirSync(docsDir).filter((f) => f.endsWith('.md'));
  const assertions = files.flatMap((f) => extractAssertions(readFileSync(join(docsDir, f), 'utf8'), f));
  assert.ok(assertions.length >= 50, `断言应≥50，实测 ${assertions.length}`);
  assert.deepEqual(checkAssertions(assertions), []);
});
