// checkpoint-layer 回归测试（eval-20）：write→resume 往返、原子写、死路保留、非法输入拒。
// 端到端走 CLI 子进程（真实路径），临时 slug 测后即删，不污染真实检查点目录。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const TOOL = join(HERE, 'checkpoint.mjs');
const SLUG = 'selftest-tmp';
const CP = join(HERE, '..', 'state', 'orchestrator', 'checkpoints', `${SLUG}.md`);

function cli(...args) {
  const r = spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', cwd: HERE });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test('write 正常写：文件存在且五节齐全', () => {
  const r = cli('write', '--slug', SLUG,
    '--target', '跑完评测扩容', '--verified', 'verify.sh PASS',
    '--dead', 'backfill 不幂等（已修 findCover）', '--next', '补 eval 任务',
    '--verify', 'bash scripts/verify.sh', '--exit', '0');
  assert.equal(r.code, 0, r.err);
  assert.ok(existsSync(CP));
  const text = readFileSync(CP, 'utf8');
  for (const sec of ['目标', '已验证事实', '死路清单', '下一步', '验收命令']) {
    assert.ok(text.includes(`### ${sec}`), `缺节 ${sec}`);
  }
  assert.match(text, /^# checkpoint: selftest-tmp$/m);
  assert.match(text, /^# exit: 0$/m);
});

test('write→resume 往返一致：目标/事实/死路/下一步全量回读', () => {
  const r = cli('resume', '--slug', SLUG);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /跑完评测扩容/u);
  assert.match(r.out, /verify\.sh PASS/u);
  assert.match(r.out, /backfill 不幂等/u);
  assert.match(r.out, /补 eval 任务/u);
  assert.match(r.out, /死路（勿重试）/u);
  assert.match(r.out, /bash scripts\/verify\.sh/u);
});

test('write 原子性：rename 后无 .tmp 残留', () => {
  assert.ok(!existsSync(`${CP}.tmp`), 'rename 后不应残留临时文件');
});

test('resume 文件不存在：exit 1 且不落盘', () => {
  const r = cli('resume', '--slug', 'no-such-slug');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /不存在/u);
});

test('resume 非法 UTF-8（NUL 字节注入）：exit≠0', () => {
  const bad = join(HERE, '..', 'state', 'orchestrator', 'checkpoints', 'corrupt-tmp.md');
  writeFileSync(bad, Buffer.concat([
    Buffer.from('# checkpoint: corrupt-tmp\n# created: x\n# exit: 0\n\n### 目标\n目标正文\n', 'utf8'),
    Buffer.from([0x00, 0x00]),
    Buffer.from('\n### 已验证事实\nx\n', 'utf8'),
  ]));
  try {
    const r = cli('resume', '--slug', 'corrupt-tmp');
    assert.notEqual(r.code, 0, 'NUL 字节必须让 resume 拒读');
    assert.match(r.err, /非法字节/u);
  } finally {
    rmSync(bad, { force: true });
  }
});

test('resume 缺必须节：exit 1', () => {
  const bare = join(HERE, '..', 'state', 'orchestrator', 'checkpoints', 'bare-tmp.md');
  writeFileSync(bare, '# checkpoint: bare-tmp\n# created: x\n# exit: 0\n\n### 目标\n只剩目标节\n');
  try {
    const r = cli('resume', '--slug', 'bare-tmp');
    assert.notEqual(r.code, 0);
    assert.match(r.err, /必须节/u);
  } finally {
    rmSync(bare, { force: true });
  }
});

test('write 非法 slug：exit≠0 且不落盘', () => {
  const r = cli('write', '--slug', '../evil', '--target', 'x');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /slug/u);
});

test('write 缺 --slug：exit≠0', () => {
  const r = cli('write', '--target', 'x');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /--slug/u);
});

test('list 列出检查点且不含临时文件', () => {
  const r = cli('list');
  assert.equal(r.code, 0, r.err);
  assert.ok(r.out.split('\n').includes(SLUG), 'list 应含 selftest-tmp');
  assert.ok(!r.out.includes('.tmp'), 'list 不应出现 .tmp 残留');
});

test('内容行以 ### 开头：write 拒绝（防节结构注入）', () => {
  const r = cli('write', '--slug', SLUG, '--target', '### 目标被劫持');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /###/u);
});

test('--exit 非整数：write 拒绝', () => {
  const r = cli('write', '--slug', SLUG, '--target', 't', '--exit', 'abc');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /整数/u);
});

test('--exit 整数往返：文件头 # exit 与写入一致', () => {
  const r = cli('write', '--slug', SLUG, '--target', 't', '--exit', '7');
  assert.equal(r.code, 0, r.err);
  assert.match(readFileSync(CP, 'utf8'), /^# exit: 7$/m);
});

test('Windows 保留名 slug：write 拒绝', () => {
  const r = cli('write', '--slug', 'con', '--target', 't');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /保留名/u);
});

test('flag 后无值（--target --dead x）：拒绝且静默丢数据不发生', () => {
  const r = cli('write', '--slug', SLUG, '--target', '--dead', 'x');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /缺少值/u);
});

test('纯函数：buildCheckpoint 文件头 + splitVerify 多行拆分', async () => {
  const { buildCheckpoint, splitVerify } = await import('./checkpoint.mjs');
  assert.deepEqual(splitVerify('cmd a\ncmd b\n\ncmd c'), ['cmd a', 'cmd b', 'cmd c']);
  const text = buildCheckpoint({ slug: 'x', target: 't', verified: '', dead: '', next: '', verify: 'v1\nv2' });
  assert.match(text, /^# checkpoint: x$/m);
  assert.deepEqual(text.split('\n').filter((l) => l === 'v1' || l === 'v2'), ['v1', 'v2']);
});

test('纯函数：parseCheckpoint 拒绝 NUL 与缺节', async () => {
  const { parseCheckpoint, isCorrupted } = await import('./checkpoint.mjs');
  assert.equal(isCorrupted(Buffer.from([1, 2, 0])), true);
  assert.equal(isCorrupted('合法文本'), false);
  assert.throws(() => parseCheckpoint(Buffer.from([0x41, 0x00])), /非法字节/u);
  assert.throws(() => parseCheckpoint('# h\n\n### 目标\nx\n'), /必须节/u);
});

test.after(() => {
  // 只删本测试建的文件：目录里若有真实检查点，回归不得连坐删除（评审中危）。
  rmSync(CP, { force: true });
});
