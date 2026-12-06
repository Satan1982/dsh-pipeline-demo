/**
 * model-route-lint.mjs — 模型路由合规 lint（直连 provider 调用检测）
 *
 * 背景：AGENTS.md「Cloud model access」一节要求云端模型一律走 MODEL_ROUTES 表或
 * 免费池场景端点（127.0.0.1:13306），代码里不得直连各家平台。semantic-review.mjs 的
 * MODEL_ROUTES 表是路由声明不是调用，但没有任何机械检查守着这条——谁把
 * `fetch('https://api.siliconflow.cn/...')` 写进调度器，门禁看不见。
 *
 * 口径（ponytail：行级正则 + 上下文豁免，不上 AST）：
 *   违规 = 同一行里同时出现 provider URL 与调用形态（fetch( / .request( / axios(），
 *   且该行不在下述豁免上下文。URL 只出现在声明/常量上下文（如 DEFAULT_ENDPOINT）
 *   不判违规——违规定义是「直接 fetch/http.request 这些 URL」，声明不是调用。
 *
 * 豁免规则表（硬编码，与判定代码一一对应，改口径先改这张表）：
 *   ① MODEL_ROUTES 表条目：行内含 `endpoint:`（对象字面量的路由声明行）
 *   ② paid: true 条目：行内含 `paid: true`（付费档走官方 API，契约允许）
 *   ③ pool-auto 场景端点：行内含 `127.0.0.1:13306`（免费池场景端点，契约允许）
 *   ④ 注释行：`//` 开头，或块注释（多行注释形式）内的行（历史说明里提到 URL 不算调用）
 *   ⑤ 测试文件（*.test.mjs）不在扫描范围：fixture 里的 URL 是数据不是调用
 *   ⑥ 自身（ci/model-route-lint.mjs）排除：正则字面量里必然含这些主机名
 *
 * 已知边界（行级口径的取舍，不追求 AST 级精度）：URL 与 fetch 分两行写的
 * （`const u = 'https://...'; fetch(u)`）抓不住——要抓得先建调用图，超出本脚本定位。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

// 三个受管 provider 主机（AGENTS.md 契约面）。openrouter 只匹配其 API 基址。
export const PROVIDER_URL_RE = /api\.siliconflow\.cn|api-inference\.modelscope\.cn|openrouter\.ai\/api/;

// 调用形态：fetch( / http.request( / https.request( / axios(
export const CALL_RE = /fetch\s*\(|\.request\s*\(|\baxios\s*\(/;

// 豁免 ③：免费池场景端点主机（端口真值见 AGENTS.md/facts.yml#port.pool）。
export const POOL_ENDPOINT = '127.0.0.1:13306';

/** 豁免 ④：注释行（// 行，或块注释内的行）。inBlock 由 lintFile 跨行维护。 */
export function isCommentLine(line, inBlock = false) {
  const t = line.trim();
  return t.startsWith('//') || inBlock || t.startsWith('/*');
}

/** 豁免 ①②③：上下文豁免（路由声明 / 付费条目 / 池端点）。 */
export function isExemptContext(line) {
  return (
    line.includes('endpoint:') // ① MODEL_ROUTES 表条目
    || line.includes('paid: true') // ② 付费档条目
    || line.includes(POOL_ENDPOINT) // ③ pool-auto 场景端点
  );
}

/** 单行判定：违规返回 true。 */
export function isViolation(line) {
  if (isCommentLine(line)) return false; // ④
  if (isExemptContext(line)) return false;
  return PROVIDER_URL_RE.test(line) && CALL_RE.test(line);
}

/**
 * lint 一段源码文本。返回 [{line, text}]（1-based 行号、行内容 trim 后）。
 * relPath 仅用于测试与报告定位。
 */
export function lintFile(text, relPath = '<string>') {
  const findings = [];
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  let inBlock = false;
  lines.forEach((raw, i) => {
    const t = raw.trim();
    if (inBlock || t.startsWith('/*')) inBlock = true;
    if (inBlock) {
      if (t.endsWith('*/')) inBlock = false; // 块注释结束，后续行恢复代码判定
      return; // 注释行豁免
    }
    if (isViolation(raw)) findings.push({ file: relPath, line: i + 1, text: raw.trim() });
  });
  return findings;
}

/** 扫描范围：ci/ 与 scripts/ 下的非测试 .mjs（豁免 ⑤⑥）。 */
export function scanTargets() {
  const out = [];
  for (const dir of ['ci', 'scripts']) {
    let entries;
    try {
      entries = readdirSync(join(HERE, '..', dir));
    } catch {
      continue; // 目录不存在（scripts/ 缺失）不算错
    }
    for (const name of entries) {
      if (!name.endsWith('.mjs')) continue;
      if (name.endsWith('.test.mjs')) continue; // ⑤
      if (dir === 'ci' && name === 'model-route-lint.mjs') continue; // ⑥
      out.push(join(HERE, '..', dir, name));
    }
  }
  return out;
}

/** 扫描整树，返回 {scanned, findings}。 */
export function lintTree() {
  const findings = [];
  let scanned = 0;
  for (const abs of scanTargets()) {
    scanned += 1;
    const rel = relative(join(HERE, '..'), abs).replace(/\\/g, '/');
    for (const f of lintFile(readFileSync(abs, 'utf8'), rel)) findings.push(f);
  }
  return { scanned, findings };
}

function main() {
  const { scanned, findings } = lintTree();
  if (findings.length === 0) {
    console.log(`model-route-lint: clean（扫描 ${scanned} 个文件，0 违规）`);
    return 0;
  }
  console.error(`model-route-lint: ${findings.length} 处直连 provider 调用（豁免表外）：`);
  for (const f of findings) {
    console.error(`  ${f.file}:${f.line}: ${f.text}`);
  }
  console.error('修法：改走 MODEL_ROUTES 表条目或免费池场景端点（127.0.0.1:13306）。');
  return 1;
}

const IS_MAIN = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (IS_MAIN) process.exit(main());
