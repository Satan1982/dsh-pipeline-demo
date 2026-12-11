// witness-cli.test.mjs — witness CLI 回归（issue #258）
// 覆盖：三子命令存在、verify-segment 断档 exit 1 / 完整 exit 0、gaps 只报告、
// backfill 缺私钥 exit 2、覆盖判据复用 findCover（commit+tree 双匹配）。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findCover } from './verify.mjs';

const CLI = path.join(import.meta.dirname, 'witness-cli.mjs');

function tmpRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'witness-cli-'));
  execFileSync('git', ['init', '-q', dir], { stdio: 'ignore' });
  execFileSync('git', ['-C', dir, 'config', 'user.email', 't@t'], { stdio: 'ignore' });
  execFileSync('git', ['-C', dir, 'config', 'user.name', 't'], { stdio: 'ignore' });
  fs.writeFileSync(path.join(dir, 'a.txt'), '1');
  execFileSync('git', ['-C', dir, 'add', '.'], { stdio: 'ignore' });
  execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'c1'], { stdio: 'ignore' });
  fs.writeFileSync(path.join(dir, 'a.txt'), '2');
  execFileSync('git', ['-C', dir, 'commit', '-q', '-am', 'c2'], { stdio: 'ignore' });
  return dir;
}

function runCli(args, opts = {}) {
  try {
    const out = execFileSync('node', [CLI, ...args], { encoding: 'utf8', ...opts });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? 1, out: (e.stdout ?? '') + (e.stderr ?? '') };
  }
}

test('verify-segment：链覆盖 base..HEAD → exit 0', () => {
  const dir = tmpRepo();
  const chain = path.join(dir, 'w.jsonl');
  fs.writeFileSync(chain, JSON.stringify({ commit: execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD']).toString().trim(), tree_after: execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD^{tree}']).toString().trim() }) + '\n');
  const r = runCli(['verify-segment', '--chain', chain, '--base', 'HEAD~1'], { cwd: dir });
  assert.equal(r.code, 0);
});

test('verify-segment：断档 → exit 1 且列清单', () => {
  const dir = tmpRepo();
  const chain = path.join(dir, 'w.jsonl');
  fs.writeFileSync(chain, ''); // 空链：HEAD 未覆盖
  const r = runCli(['verify-segment', '--chain', chain, '--base', 'HEAD~1'], { cwd: dir });
  assert.equal(r.code, 1);
  assert.match(r.out, /未覆盖/);
});

test('gaps：未覆盖提交清单（只报告 exit 0）', () => {
  const dir = tmpRepo();
  const chain = path.join(dir, 'w.jsonl');
  fs.writeFileSync(chain, '');
  const r = runCli(['gaps', '--chain', chain], { cwd: dir });
  assert.equal(r.code, 0);
  assert.match(r.out, /未覆盖提交：\d+/);
});

test('backfill：缺私钥 exit 2（fail-closed）', () => {
  const dir = tmpRepo();
  const r = runCli(['backfill', '--from', 'HEAD~1', '--to', 'HEAD'], { cwd: dir, env: { ...process.env, DSH_WITNESS_KEY: '', DSH_SECRETS_DIR: '', DSH_WITNESS_KEY_ID: '' } });
  assert.equal(r.code, 2);
});

test('backfill：重复回填幂等（已覆盖跳过，不崩）——const skipped++ 回归', () => {
  const dir = tmpRepo();
  const chain = path.join(os.tmpdir(), `witness-chain-${process.pid}-${Date.now()}.jsonl`);
  // 预置覆盖条目（commit+tree 双匹配）：backfill 走跳过分支，不触发 attest（tmpRepo 无门禁文件）
  const commit = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD']).toString().trim();
  const tree = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD^{tree}']).toString().trim();
  fs.writeFileSync(chain, `${JSON.stringify({ commit, tree_after: tree })}\n`);
  const env = { ...process.env, DSH_WITNESS_KEY: path.join(dir, 'dummy.pem'), DSH_WITNESS_KEY_ID: 'test-key', DSH_WITNESS_FILE: chain };
  const r = runCli(['backfill', '--from', 'HEAD~1', '--to', 'HEAD'], { cwd: dir, env });
  assert.equal(r.code, 0, `已覆盖提交应跳过且不崩，got: ${r.out}`);
  assert.match(r.out, /已覆盖，跳过/);
  fs.rmSync(chain, { force: true });
});

test('覆盖判据与 verify.mjs findCover 一致（commit+tree_after 双匹配）', () => {
  const covered = { commit: 'a'.repeat(40), tree_after: 'b'.repeat(40) };
  assert.equal(findCover([covered], { commit: covered.commit, tree: covered.tree_after }), covered);
  // tree 变了不算覆盖（双匹配不得退化为单匹配）
  assert.equal(findCover([covered], { commit: covered.commit, tree: 'c'.repeat(40) }), null);
});
