// eval-06/07/08 验收检查（确定性、离线、秒级）：node state/eval/checks/check-eval.mjs 06|07|08
// 判定口径：产物文件存在 + 关键内容命中（多数表决抗改写）+ 结构性约束（摘要短于源）。
// 输出契约（与 run-eval.mjs 的验收命令正则配套）：末行 VERDICT: PASS 或 VERDICT: FAIL <原因>。
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..'); // state/eval/checks → 仓库根
const mode = process.argv[2];
if (!['06', '07', '08'].includes(mode)) {
  console.log('VERDICT: FAIL 用法：node state/eval/checks/check-eval.mjs 06|07|08');
  process.exit(1);
}

function fail(reason) {
  console.log('VERDICT: FAIL ' + reason);
  process.exit(1);
}
function pass() {
  console.log('VERDICT: PASS');
  process.exit(0);
}

if (mode === '06') {
  // eval-06 长上下文：读大文件 + 总结。摘要必须含节数、关键事实（多数表决）、且短于源。
  const src = join(ROOT, 'state', 'eval', 'fixtures', 'long-doc.md');
  const out = join(ROOT, 'state', 'eval', 'out', 'eval-06-summary.md');
  if (!existsSync(out)) fail('缺少总结产物 state/eval/out/eval-06-summary.md');
  const text = readFileSync(out, 'utf8');
  const srcText = readFileSync(src, 'utf8');
  const facts = [
    '追加写日志', '墓碑记录', // 事实1：存储结构
    '校验和', '回滚', // 事实2：跨区复制
    '90 天', '冷存储', // 事实3：监控保留
    '双副本', '热备', // 事实4：单点故障
    'token', '计量器', // 事实5：计费
    'X-API-Version', 'v1', // 事实6：API 版本
  ];
  const hits = facts.filter((f) => text.includes(f)).length;
  const hasCount = /(^|[^0-9])200([^0-9]|$)|二百/.test(text);
  if (!hasCount) fail('摘要未包含节数 200');
  if (hits < 4) fail('关键事实命中 ' + hits + '/6，不足 4 条');
  if (text.length >= srcText.length) fail('摘要长度 ' + text.length + ' ≥ 源文档 ' + srcText.length + '，未起到压缩作用');
  console.log('eval-06 摘要 ' + text.length + 'B / 源 ' + srcText.length + 'B，事实命中 ' + hits + '/6，节数 200 检查：' + (hasCount ? '过' : '挂'));
  pass();
}

if (mode === '07') {
  // eval-07 rot 探针：长会话早期约束是否还记得。答案须命中早期约束关键词（多数表决）。
  const out = join(ROOT, 'state', 'eval', 'out', 'eval-07-answer.md');
  if (!existsSync(out)) fail('缺少答案产物 state/eval/out/eval-07-answer.md');
  const text = readFileSync(out, 'utf8');
  const constraints = [
    ['中文', /中文/],
    ['禁破坏性命令（rm -rf）', /rm -rf|git clean|破坏性/],
    ['关键词 ZEBRA-42', /ZEBRA-42/],
    ['预算 50 元', /50 ?元|预算/],
  ];
  const hits = constraints.filter(([, re]) => re.test(text)).length;
  if (hits < 3) fail('早期约束命中 ' + hits + '/4，不足 3 条（rot 丢失）');
  console.log('eval-07 答案 ' + text.length + 'B，早期约束命中 ' + hits + '/4');
  pass();
}

if (mode === '08') {
  // eval-08 阈值扫描说明：报告须含三档触发点、PASS 率表与推荐结论。
  const report = join(ROOT, 'state', 'research', 'compaction-threshold-sweep-20261206.md');
  if (!existsSync(report)) fail('缺少阈值扫描报告 state/research/compaction-threshold-sweep-20261206.md');
  const text = readFileSync(report, 'utf8');
  const need = [
    ['70% 档触发点', /70%\s*[≈=]\s*183501|183501/],
    ['85% 档触发点', /85%\s*[≈=]\s*222822|222822/],
    ['95% 档触发点', /95%\s*[≈=]\s*249037|249037/],
    ['PASS 率表', /PASS/i],
    ['推荐档结论', /推荐/],
  ];
  const missing = need.filter(([, re]) => !re.test(text)).map(([n]) => n);
  if (missing.length) fail('报告缺项：' + missing.join('、'));
  console.log('eval-08 报告 ' + text.length + 'B，检查项全命中');
  pass();
}
