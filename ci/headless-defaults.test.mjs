// 无人值守执行入口的「默认档」回归测试（2026-11-08 起本地大模型档已删除）。
//
// 为什么要有: 2026-11-06 之前 `ci/headless-task.sh` 默认给 `danger-full-access` 并注入三把真 key；
// 那次改默认值之后 281 条测试一条都没拦。这几条静态断言就是那道门。
// 2026-11-08 用户裁决「新方案以后都停用本地大模型」后，默认本地 Lemonade 也删了：
// 入口只认显式 DSH_HEADLESS_PATCH，缺 patch 就 fail-closed。
//
// 只做文本断言、不 spawn bash：本机子进程管道受限会报 spawn EPERM，
// 拿它去测「默认值」会让测试本身变成环境问题的受害者（门禁失败 ≠ 代码坏）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCRIPT = readFileSync(path.join(ROOT, 'ci', 'headless-task.sh'), 'utf8');
const DISPATCH = readFileSync(path.join(ROOT, 'ci', 'dispatch.mjs'), 'utf8');

test('默认权限档是 auto（方案 B 三档分档），且没有任何代码路径默认设 danger-full-access', () => {
  assert.equal(SCRIPT.includes('DSH_PERMISSION_MODE:-danger-full-access'), false);
  // 方案 B（2026-12-06）：策略档 ask/auto/never 默认 auto，映射成运行时档 workspace-write
  // （2026-12-06 实测修正：sandbox-policy 只认 read-only|workspace-write|danger-full-access，
  // 传 auto 整棵服务树 pending）。映射存在、默认策略档是 auto、旧运行时档值原样透传。
  assert.equal(SCRIPT.includes('PERMISSION_RAW="${DSH_PERMISSION_MODE:-auto}"'), true, '默认策略档应为 auto');
  assert.equal(SCRIPT.includes("auto) export DSH_PERMISSION_MODE=\"workspace-write\""), true, 'auto 应映射为 workspace-write');
  assert.equal(SCRIPT.includes("read-only|workspace-write|danger-full-access)"), true, '旧调用方的运行时档应原样透传');
});

test('两条辅助派活路径（CI 修复 / rebase）都显式注入 DSH_PERMISSION_MODE，不靠入口默认兜底', () => {
  // 方案 B 尾巴批 T1（2026-12-06）：headless-task.sh 对缺失的 DSH_PERMISSION_MODE 兜底 auto，
  // 行为虽同但不可审计——「没传」与「显式传 auto」在日志/审计里不可区分；两条写路径必须显式钉档。
  assert.equal(DISPATCH.includes("DSH_PERMISSION_MODE: 'auto'"), true, 'CI 修复路径 runHeadless env 应显式含 DSH_PERMISSION_MODE=auto');
  assert.equal(DISPATCH.includes("rebaseEnv.DSH_PERMISSION_MODE = 'auto'"), true, 'rebase 路径 rebaseEnv 应显式钉 DSH_PERMISSION_MODE=auto');
});

test('默认不注入真 key：三把 key 的注入都关在 ALLOW_CREDS 分支里', () => {
  assert.equal(SCRIPT.includes('DSH_HEADLESS_ALLOW_CREDS'), true);
  const gateAt = SCRIPT.indexOf('if [ "$ALLOW_CREDS" = "1" ]; then');
  assert.notEqual(gateAt, -1, '缺少 ALLOW_CREDS 开关分支');
  for (const key of ['SILICONFLOW_API_KEY', 'DEEPSEEK_API_KEY', 'MODELSCOPE_API_TOKEN']) {
    const at = SCRIPT.indexOf(key);
    assert.notEqual(at, -1, `${key} 的注入逻辑被删了？`);
    assert.ok(at > gateAt, `${key} 出现在开关之前，等于默认注入`);
  }
});

test('主档是 Strata 本地 Qwen4（2026-12-11 用户裁决：免费池不稳定），备档免费池', () => {
  // 2026-11-08 v3 曾删除本地档；2026-12-11 #270 冒烟实测免费池三 attempt 全 TRANSPORT 中断，
  // 用户裁决主档改指 Strata（13305，无需 key）。LEMONADE 旧路由仍不许残留。
  // LEMONADE 只允许出现在 SCRUB_ENV 凭据清洗正则里（LEMONADE_HOME_API_KEY），不许有本地路由逻辑。
  assert.equal(DISPATCH.includes('LEMONADE'), true, 'LEMONADE 应仅在 SCRUB_ENV 清洗正则中');
  assert.equal(DISPATCH.indexOf('LEMONADE') === DISPATCH.indexOf('LEMONADE_HOME_API_KEY'), true, 'LEMONADE 唯一出现处应是凭据清洗');
  for (const needle of ['headless-local.yml', '预热本地模型', '/health 预热']) {
    assert.equal(DISPATCH.includes(needle), false, `仍残留旧本地路由：${needle}`);
  }
  assert.equal(DISPATCH.includes('13305'), true, '主档应指向 Strata 13305');
  assert.equal(DISPATCH.includes('qwen4-35b-a3b-ud-q4_k_xl'), true, '主档模型应为 Qwen4');
  // Strata 免 key 路由：声明占位 apiKeyEnv=STRATA_NOAUTH（llm-pi-ai 要求声明了就要有值），
  // 派单 env 里 export 占位值（2026-12-11 实测定稿）。
  const strataFn = DISPATCH.slice(
    DISPATCH.indexOf('function writeStrataPatch'),
    DISPATCH.indexOf('function writeStrongPatch'),
  );
  const strataYml = strataFn.slice(strataFn.indexOf('const yml = ['), strataFn.indexOf('].join(NL)'));
  assert.equal(strataYml.includes("'        apiKeyEnv: STRATA_NOAUTH'"), true, 'Strata patch 应声明占位 apiKeyEnv');
  assert.equal(DISPATCH.includes("STRATA_NOAUTH: 'strata-local-noauth'"), true, '派单 env 应注入占位值');
  assert.equal(existsSync(path.join(ROOT, 'ci', 'headless-local.yml')), false, '旧本地路由文件应已删除');
});

test('路由 patch 只来自显式环境变量，缺省为空', () => {
  assert.equal(SCRIPT.includes('PATCH="${DSH_HEADLESS_PATCH:-}"'), true);
  assert.equal(SCRIPT.includes('ci/headless-local.yml'), false);
});

test('缺 patch 时 fail-closed：报错并退出 1，不回退任何本地档', () => {
  assert.match(SCRIPT, /未指定模型路由 patch/u);
  const at = SCRIPT.indexOf('未指定模型路由 patch');
  assert.ok(SCRIPT.slice(at).includes('exit 1'), '缺 patch 分支没有 exit 1');
});

test('调度器重投：主档 Strata 本地、备档免费池；旧本地槽位判据已删', () => {
  assert.equal(DISPATCH.includes('localLaneEnabled'), false, 'dispatch 仍引用本地档开关');
  assert.equal(DISPATCH.includes('laneVerdict'), false, 'dispatch 仍残留本地槽位判据');
  // 13305 现在合法（Strata 主档），但只允许出现在 Strata 专用写法里，不许回退成旧通用本地路由。
  assert.equal(DISPATCH.includes('strataUp'), true, 'Strata 探活函数应存在');
  assert.equal(DISPATCH.includes('writeStrataPatch'), true, 'Strata patch 生成函数应存在');
});

test('干跑输出是 6 行契约（方案 B 增 permission_mode 行；探活已删，local=off 固定值）', () => {
  const dry = SCRIPT.slice(SCRIPT.indexOf('if [ "${DSH_HEADLESS_DRY:-}" = "1" ]; then'));
  const body = dry.slice(0, dry.indexOf('\nfi\n'));
  const stdoutEchoes = body.split('\n').filter((l) => /^  echo ".*"$/.test(l));
  assert.equal(stdoutEchoes.length, 6, `干跑 stdout 行数应恒为 6（方案 B 起含 permission_mode），实际 ${stdoutEchoes.length}`);
  assert.equal(body.includes('local=off'), true);
  assert.equal(body.includes('permission_mode='), true, '方案 B：DRY 契约必须含权限档行');
});

test('入口不经 dsh.cmd 传任务（cmd.exe 会把任务里的 < > 当重定向）', () => {
  assert.equal(SCRIPT.includes('ELECTRON_RUN_AS_NODE=1 exec'), true, '入口没绕过 cmd.exe');
  assert.equal(SCRIPT.includes('dsh-desktop-host/lib/cli.js'), true, '入口没指向 node CLI');
});

test('继承来的 DSH_SESSION_ID 不被当成续跑会话', () => {
  assert.equal(SCRIPT.includes('[ -n "${DSH_HEADLESS_RESUME:-}" ] && [ -n "${DSH_SESSION_ID:-}" ]'), true);
  assert.equal(DISPATCH.includes("runEnv.DSH_HEADLESS_RESUME = resumeId ? '1' : '';"), true);
});

test('clean 环境带上 Windows 生存变量（否则 bash.exe 0xC0000142）', () => {
  assert.equal(DISPATCH.includes('function winEnv()'), true, '缺少 winEnv()');
  assert.match(DISPATCH, /WIN_KEEP = \[[^\]]*'SystemRoot'/u, 'winEnv 必须带 SystemRoot');
  assert.match(DISPATCH, /env: \{ \.\.\.winEnv\(\), \.\.\.scrubbedEnv\(\)/u, 'headless 的 clean env 没带上 winEnv');
});
