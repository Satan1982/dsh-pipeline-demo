// 只加载 dispatcher，不执行它。目的：模块级错误（漏写的 const、TDZ、拼错的导入）
// 在 import 时就会抛，而 `node --check` 只看语法，抓不到。
// 这个文件存在的理由是一次真实事故：脱敏改写时误删了 `const TIMEOUT`，
// 门禁全绿、CI 全绿，但调度器一起来就 ReferenceError。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('dispatcher 模块可以被完整加载', async () => {
  process.env.DSH_DISPATCH_LOAD_ONLY = '1';
  // CI 上没有 .secrets：把凭证目录指到不存在的路径，逼出「模块顶层读了 token」这类错误。
  process.env.DSH_SECRETS_DIR = process.env.DSH_SECRETS_DIR || 'D:/nonexistent-secrets';
  process.env.DSH_GITHUB_TOKEN_FILE = process.env.DSH_GITHUB_TOKEN_FILE || 'D:/nonexistent-secrets/github-token.txt';
  process.env.DSH_PERMISSION_MODE = process.env.DSH_PERMISSION_MODE ?? 'workspace-write';
  const mod = await import('../ci/dispatch.mjs');
  assert.equal(typeof mod, 'object');
});

// #275 回归：TDZ 崩溃类——「模块加载期调用点引用了后文才声明的 const」——在 Windows 本地
// 测不出来（bash 存在 → BASH 探测不走 log 分支），只有 Linux CI（候选路径全不存在）才触发，
// 于是门禁全绿、CI 全红、agent 三次都修不彻底（每次只挪了被点名那个符号）。用静态顺序断言
// 把整组依赖钉死：任何平台上「声明行号 < 调用行号」被破坏都会红。
test('日志基础设施声明顺序：log 及其依赖都在 BASH 探测调用点之前', () => {
  const src = readFileSync(new URL('../ci/dispatch.mjs', import.meta.url), 'utf8');
  const lines = src.split(/\r?\n/);
  const declLine = (re) => lines.findIndex((l) => re.test(l));
  const callLine = lines.findIndex((l) => /^if \(!existsSync\(BASH\)\) log\(/.test(l));
  assert.ok(callLine >= 0, 'BASH 探测调用点存在');
  for (const re of [
    /^const REPO_DIR = REPO_DIR_RAW;/,
    /^const LOG_DIR = /,
    /^const LOG_FILE = /,
    /^const stamp = /,
    /^let LOG_READONLY = /,
    /^const log = /,
  ]) {
    const at = declLine(re);
    assert.ok(at >= 0, `声明缺失：${re}`);
    assert.ok(at < callLine, `声明（${at}）晚于调用点（${callLine}）：${re}`);
  }
});

// #270 seg-5：--issue 单跑此前完全不互斥（2026-12-11 j/k/m 三实例同时跑 attempt 日志互冻 20 分钟）。
// 按单分片锁：同单串行、不同单互不影响；陈旧锁（进程已死）可接管。
test('acquireLock：同文件第二次拿锁被拒，release 后可再拿；不同文件互不影响', async () => {
  process.env.DSH_DISPATCH_LOAD_ONLY = '1';
  const mod = await import('../ci/dispatch.mjs');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dispatch-lock-'));
  const fileA = path.join(dir, 'lock-a');
  const fileB = path.join(dir, 'lock-b');
  try {
    const first = mod.acquireLock(fileA);
    assert.equal(first.ok, true, '首次拿锁应成功');
    const second = mod.acquireLock(fileA);
    assert.equal(second.ok, false, '同一文件第二次必须被拒（互斥）');
    assert.ok(second.holder?.pid, '被拒时要给出持有者信息');
    const other = mod.acquireLock(fileB);
    assert.equal(other.ok, true, '不同文件（不同单）不受影响');
    other.release?.();
    first.release?.();
    const third = mod.acquireLock(fileA);
    assert.equal(third.ok, true, 'release 后可再拿');
    third.release?.();
    assert.equal(existsSync(fileA), false, 'release 应删掉锁文件');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
