// #277 静态断言：门禁实体里「硬编码 C:/ 且无 env 覆盖且无 fallback」的 git 路径声明直接红。
// #275 的教训（BASH 探测本地测不出 Linux 行为）举一反三：盲区从 dispatch 一个文件扩到全部门禁实体——
// precommit.mjs / semantic-review.mjs 曾硬编码 Windows git 路径，Linux 上 spawn 直接失败、钩子全断。
// 统一解析链（与 dispatch.mjs 的 BASH_CANDIDATES 同款）：env DSH_GIT → Windows 候选探测 → 'git'（PATH）兜底。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_GIT as GATE_SNAPSHOT_GIT } from './gate-snapshot.mjs';
import { DEFAULT_GIT as DRIFT_GUARD_GIT } from './drift-guard.mjs';

const CI_DIR = join(dirname(fileURLToPath(import.meta.url)));

// 声明行直接以 'C:/Program Files/Git...' 字面量赋值（export const/let 都算）。
const HARDCODED_RE = /^\s*(?:export\s+)?(?:const|let)\s+\w+\s*=\s*['"]C:\/Program Files\/Git/;
// 有 env 覆盖 / || 兜底 / 三元探测 / existsSync 探测 = 有出路，不算硬编码。
const HAS_ESCAPE_RE = /process\.env|\|\||\?|existsSync/;

test('门禁实体 git 路径解析链：硬编码 C:/Program Files/Git 且无 env 覆盖/fallback 即红（#277）', () => {
  const files = readdirSync(CI_DIR).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs'));
  assert.ok(files.length >= 50, `ci/ 顶层应有大量门禁实体，实测 ${files.length}`);
  const offenders = [];
  for (const f of files) {
    const lines = readFileSync(join(CI_DIR, f), 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      if (!HARDCODED_RE.test(line)) return;
      if (HAS_ESCAPE_RE.test(line)) return;
      offenders.push(`${f}:${i + 1} ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, [], '硬编码 git 路径且无 env 覆盖/fallback（#275 盲区扩面）：\n' + offenders.join('\n'));
});

// 规则自检：这条断言必须真能抓到旧写法，否则它永远绿、等于没写（#275 的元教训）。
test('静态规则自检：旧式硬编码被抓，带出路的写法放行', () => {
  const hardcoded = 'const GIT = \'C:/Program Files/Git/cmd/git.exe\';';
  assert.ok(HARDCODED_RE.test(hardcoded), '旧式硬编码应命中声明正则');
  assert.ok(!HAS_ESCAPE_RE.test(hardcoded), '旧式硬编码应判无出路');
  // env 覆盖写法：RHS 直接是 process.env 调用，不是字面量赋值，天然放行。
  const envOverridden = 'const GIT = process.env.DSH_GIT || \'C:/Program Files/Git/cmd/git.exe\';';
  assert.ok(!HARDCODED_RE.test(envOverridden), 'env 覆盖写法不应命中声明正则（直接字面量赋值才算硬编码）');
  // 候选数组写法：字面量在数组元素行，不命中声明正则。
  const candidateChain = 'const GIT_CANDIDATES = [\n  \'C:/Program Files/Git/cmd/git.exe\',\n].filter(Boolean);';
  assert.ok(!HARDCODED_RE.test(candidateChain.split('\n')[0]), '候选数组首行不应命中声明正则');
});

// 行为口径：解析结果要么是 PATH 的 'git'，要么是真实存在的候选——任何平台都成立。
// Windows 上优先 Windows 路径（验收标准 1 的行为不变部分）；Linux 上候选落空走 PATH 兜底。
test('DEFAULT_GIT 解析链：结果要么是 PATH git，要么是真实存在的候选（#277）', () => {
  for (const [modName, git] of [['gate-snapshot', GATE_SNAPSHOT_GIT], ['drift-guard', DRIFT_GUARD_GIT]]) {
    assert.equal(typeof git, 'string', `${modName}.DEFAULT_GIT 应为字符串`);
    assert.ok(git.length > 0, `${modName}.DEFAULT_GIT 不应为空`);
    if (git !== 'git') {
      assert.ok(existsSync(git), `${modName}.DEFAULT_GIT=${git} 不存在——解析链没落到真实候选`);
    }
  }
});
