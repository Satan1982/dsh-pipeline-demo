// ci/permission-policy.test.mjs —— 权限分档（ask/auto/never）单测（方案 B）。
// 覆盖：三档各 2 例 + never×凭据互斥 + 未知操作 fail-closed + RUNTIME_MODES 三档 1:1
// 表断言 + runtimeMode/modeFromEnv 非法值抛错路径（方案 B 与 P1-2 的验收口径一致）。
// 放在 ci/ 顶层：verify.sh 的测试清单只 glob `ci/*.test.mjs`。
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALLOW_OPS,
  ASK_OPS,
  NEVER_OPS,
  PERMISSION_MODES,
  RUNTIME_MODES,
  decide,
  decideOp,
  modeFromEnv,
  normalizeLane,
  runtimeMode,
} from './permission-policy.mjs';

test('合法档位恰好三档：ask / auto / never', () => {
  assert.deepEqual([...PERMISSION_MODES], ['ask', 'auto', 'never']);
  assert.equal(PERMISSION_MODES.length, 3);
});

// ---- auto 档（2 例）----

test('auto：docs lane 无风险标记 → auto（低风险自动放行）', () => {
  const r = decide('docs', []);
  assert.equal(r.mode, 'auto');
  assert.match(r.reason, /docs/);
});

test('auto：standard lane 只带读/lint/test 类标记 → auto', () => {
  const r = decide('standard', ['read-file', 'lint', 'test']);
  assert.equal(r.mode, 'auto');
  assert.match(r.reason, /standard/);
});

// ---- ask 档（2 例）----

test('ask：high-risk lane → ask（写前停下等人确认）', () => {
  const r = decide('high-risk', []);
  assert.equal(r.mode, 'ask');
  assert.match(r.reason, /high-risk/);
});

test('ask：standard lane 带 write 标记 → ask（写操作不因 lane 宽松放行）', () => {
  const r = decide('standard', ['write']);
  assert.equal(r.mode, 'ask');
  assert.match(r.reason, /write/);
});

// ---- never 档（2 例）----

test('never：docs lane 带 git-push 标记 → never（deny 压倒 lane 宽松）', () => {
  const r = decide('docs', ['git-push']);
  assert.equal(r.mode, 'never');
  assert.match(r.reason, /git-push/);
});

test('never：high-risk lane 带 rm-rf 标记 → never', () => {
  const r = decide('high-risk', ['rm-rf']);
  assert.equal(r.mode, 'never');
  assert.match(r.reason, /rm-rf/);
});

// ---- never × CREDS 互斥（方案 B 的安全边界）----

test('never×CREDS：creds-read 在任何 lane 都 never（docs/standard 也不能读凭据）', () => {
  for (const lane of ['docs', 'standard', 'high-risk']) {
    const r = decide(lane, ['creds-read']);
    assert.equal(r.mode, 'never', `lane=${lane} 带 creds-read 必须 never`);
    assert.match(r.reason, /creds-read/);
  }
});

test('never×CREDS：creds-read 与低风险标记同带时 deny 仍优先（deny 列表与 allow 列表分离）', () => {
  const r = decide('docs', ['creds-read', 'read-file', 'lint']);
  assert.equal(r.mode, 'never');
  const denied = ['creds-read'];
  assert.ok(r.reason.includes(denied[0]));
});

test('never×CREDS：secrets-read 别名同档，任何 lane → never', () => {
  assert.equal(decide('standard', ['secrets-read']).mode, 'never');
});

test('never×CREDS：操作级 decideOp 在 auto 档下读凭据也是 deny', () => {
  const r = decideOp('creds-read', 'auto');
  assert.equal(r.decision, 'deny');
  assert.equal(r.mode, 'auto');
});

// ---- 未知操作 fail-closed ----

test('未知风险标记 → ask（fail-closed：停下问人，不自动放行）', () => {
  const r = decide('docs', ['definitely-not-a-real-op']);
  assert.equal(r.mode, 'ask');
  assert.match(r.reason, /未知/);
});

test('未知 lane / 缺失 lane → 按 high-risk（ask，与 risk-lane parseLane 同口径）', () => {
  assert.equal(normalizeLane(''), 'high-risk');
  assert.equal(normalizeLane('lane:low'), 'high-risk');
  assert.equal(decide(undefined, []).mode, 'ask');
  assert.equal(decide('docs-typo', []).mode, 'ask');
});

test('未知操作在 auto 档下 decideOp 也 fail-closed → ask', () => {
  const r = decideOp('mystery-op', 'auto');
  assert.equal(r.decision, 'ask');
});

test('未知权限档 decideOp fail-closed → ask', () => {
  const r = decideOp('write', 'workspace-write');
  assert.equal(r.decision, 'ask');
  assert.match(r.reason, /workspace-write/);
});

// ---- 决策表常量自洽 ----

test('deny / ask / allow 三列表分离，never 列表不含低风险操作', () => {
  assert.ok(!NEVER_OPS.has('read-file'));
  assert.ok(!NEVER_OPS.has('lint'));
  assert.ok(ASK_OPS.has('write'));
  assert.ok(ALLOW_OPS.has('test'));
  // never 命中时 decide 优先于 ask 列表（deny 压倒一切）
  assert.equal(decide('high-risk', ['git-push', 'write']).mode, 'never');
});

// ---- modeFromEnv（唯一 impure seam）----

test('modeFromEnv：默认 auto，非法值抛错（入口层据此 exit 1）', () => {
  assert.equal(modeFromEnv({}), 'auto');
  assert.equal(modeFromEnv({ DSH_PERMISSION_MODE: '' }), 'auto');
  assert.equal(modeFromEnv({ DSH_PERMISSION_MODE: 'NEVER' }), 'never');
  assert.throws(() => modeFromEnv({ DSH_PERMISSION_MODE: 'workspace-write' }), /非法/);
});

// ---- runtimeMode（策略档 → 运行时档，2026-12-06 实测修正）----

test('runtimeMode：auto→workspace-write（生产常态）', () => {
  assert.equal(runtimeMode('auto'), 'workspace-write');
  assert.equal(runtimeMode('AUTO'), 'workspace-write');
});

test('runtimeMode：ask→read-only（无人值守没有审批人，「停下等人」退化为「不写」）', () => {
  assert.equal(runtimeMode('ask'), 'read-only');
});

test('runtimeMode：never→read-only（策略层另加 never deny）', () => {
  assert.equal(runtimeMode('never'), 'read-only');
});

test('runtimeMode：非法档抛错（fail-closed，不静默映射）', () => {
  assert.throws(() => runtimeMode('workspace-write'), /非法内部档/);
  assert.throws(() => runtimeMode(''), /非法内部档/);
  assert.throws(() => runtimeMode(undefined), /非法内部档/);
});

test('RUNTIME_MODES 与三档一一对应（映射表无遗漏档位）', () => {
  assert.deepEqual(Object.keys(RUNTIME_MODES).sort(), ['ask', 'auto', 'never']);
  for (const m of PERMISSION_MODES) {
    assert.equal(typeof RUNTIME_MODES[m], 'string');
  }
});

// ---- RUNTIME_MODES 三档 1:1 表断言（P1-2，permission-policy.mjs:115）----

test('RUNTIME_MODES 三档 1:1 表断言：auto→workspace-write / ask→read-only / never→read-only', () => {
  // 表断言口径：与源码 RUNTIME_MODES（permission-policy.mjs:115）逐键逐值钉死——
  // 改映射必须同批改本测试，不许只改一边（表与断言 1:1 是防漂移机械检查）。
  const expected = { auto: 'workspace-write', ask: 'read-only', never: 'read-only' };
  assert.deepEqual(
    Object.keys(RUNTIME_MODES).sort(),
    Object.keys(expected).sort(),
    'RUNTIME_MODES 键集必须与内部三档完全一致（无遗漏、无多余）',
  );
  for (const [mode, runtime] of Object.entries(expected)) {
    assert.equal(RUNTIME_MODES[mode], runtime, `RUNTIME_MODES[${mode}] 必须 1:1 映射 ${runtime}`);
    assert.equal(runtimeMode(mode), runtime, `runtimeMode(${mode}) 必须返回 ${runtime}`);
  }
});

test('RUNTIME_MODES 断言反向钉死：运行时执行层值不得被当内部档（read-only/workspace-write/danger-full-access）', () => {
  // 执行层值（sandbox-policy 合法值）混入内部档即映射表被污染，runtimeMode 必须拒。
  for (const runtime of ['read-only', 'workspace-write', 'danger-full-access']) {
    assert.throws(
      () => runtimeMode(runtime),
      /非法内部档/,
      `runtimeMode(${runtime})：执行层值不是内部档，必须抛错`,
    );
  }
});

// ---- modeFromEnv 非法值抛错路径表（P1-2，permission-policy.mjs:127-134）----

test('modeFromEnv：非法值抛错路径表（执行层值/未知档/数字串均 fail-closed 抛错，不静默回退）', () => {
  for (const bad of ['workspace-write', 'danger-full-access', 'read-only', 'bogus', '123', 'auto;never']) {
    assert.throws(
      () => modeFromEnv({ DSH_PERMISSION_MODE: bad }),
      (err) => err.message.includes(`DSH_PERMISSION_MODE 非法：${bad}`),
      `DSH_PERMISSION_MODE=${bad} 必须抛错且报出原值`,
    );
  }
});

test('modeFromEnv：合法值大小写/空白归一后仍可判（NEVER→never、auto→auto），只有真非法才抛', () => {
  assert.equal(modeFromEnv({ DSH_PERMISSION_MODE: ' NEVER ' }), 'never');
  assert.equal(modeFromEnv({ DSH_PERMISSION_MODE: 'Auto' }), 'auto');
  assert.equal(modeFromEnv({ DSH_PERMISSION_MODE: 'ask' }), 'ask');
});
