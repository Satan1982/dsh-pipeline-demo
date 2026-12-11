#!/usr/bin/env node
// ci/doc-drift.mjs —— 文档语义漂移探针（#265 立项，reviewer-glm-drift 评审后建）。
//
// 为什么：docs/repo-map.md 的行数断言（dispatch.mjs 3115 行）实测已漂 +69 行无人察觉——
// 静态索引靠人肉重跑必漂。doc-refs-check 只管路径存在，这里管「断言 vs 实测」。
//
// 只抽机械可验两类（ponytail：正则可判的才做，语义比对不做）：
//   ① 命令调用：node ci/x.mjs --flag → 文件存在；带 --help 的再跑 --help 断言 flag 在输出里
//   ② 行数断言：dispatch.mjs（3115 行）→ wc -l 实测比对
// 排除带日期报告（assessment-*/progress-*/report-*/design-*）：历史复盘叙述，不是当前态断言。
//
// 用法：node ci/doc-drift.mjs [--docs <dir>]  → 有漂移 exit 1（CI 可 gate），无漂移 exit 0。
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(HERE, '..');
const DEFAULT_DOCS = join(ROOT, 'docs');

// 历史复盘叙述：带日期后缀的报告不抽（当时为真≠现在为真，且没法机验）。
const REPORT_RE = /-(?:20\d{2}-\d{2}-\d{2}|20\d{6})(?:\.\w+)?$/;

// ② 行数断言：文件名……（N 行）——树状图里名字与行数之间隔着注释（# 常驻调度器主循环（3115 行））。
// 间隙允许恰好一个收尾反引号（散文 `file`（213 行）），但再多一个反引号就断——
// 「A.mjs` 与 `B.mjs`（213 行）」里 A 后面隔了反引号+散文，不会被错安 213。
const LINES_RE = /([A-Za-z0-9_.-]+\.(?:mjs|sh|md|py|ps1|json))`?[^`（(（\n]*[（(]\s*(\d+)\s*行/g;
// ① 命令调用：node|bash ci/... 或 scripts/...（带 --help 的才真跑 --help）
const CMD_RE = /(?:node|bash)\s+((?:ci|scripts)\/[A-Za-z0-9_.-]+\.(?:mjs|sh))\s+([^\n#]*)/g;

export function extractAssertions(text, docFile) {
  const out = [];
  const lines = text.split('\n');
  lines.forEach((line, idx) => {
    if (REPORT_RE.test(docFile)) return;
    let m;
    LINES_RE.lastIndex = 0;
    while ((m = LINES_RE.exec(line)) !== null) {
      out.push({ kind: 'lines', doc: docFile, line: idx + 1, file: m[1], claimed: Number(m[2]) });
    }
    CMD_RE.lastIndex = 0;
    while ((m = CMD_RE.exec(line)) !== null) {
      const flags = m[2].trim();
      out.push({ kind: 'cmd', doc: docFile, line: idx + 1, file: m[1], flags });
    }
  });
  return out;
}

function wcLines(repoFile) {
  // 对齐 wc -l 口径（数换行符）：文件末尾有换行时 split 多算一行
  const text = readFileSync(repoFile, 'utf8');
  const n = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
  return n;
}

function helpHasFlag(tool, flag) {
  try {
    const out = execFileSync('node', [tool, '--help'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    return out.includes(flag);
  } catch {
    return false; // --help 失败本身就是漂移
  }
}

// 文档里的相对路径基准不一（repo-map 的树在 ci/ 下、manual 在仓根）→ 多基准解析
function resolveRepoFile(rel) {
  for (const base of ['', 'ci', 'scripts', 'docs']) {
    const abs = join(ROOT, base, rel);
    if (existsSync(abs)) return abs;
  }
  return null;
}

export function checkAssertions(assertions, { runHelp = true } = {}) {
  const findings = [];
  for (const a of assertions) {
    const abs = resolveRepoFile(a.file);
    if (a.kind === 'lines') {
      if (!abs) { findings.push({ ...a, actual: '文件不存在' }); continue; }
      const actual = wcLines(abs);
      if (actual !== a.claimed) findings.push({ ...a, actual });
    } else if (runHelp && /\s--help\b/.test(a.flags)) {
      if (!abs) { findings.push({ ...a, actual: '文件不存在' }); continue; }
      for (const flag of a.flags.match(/--[A-Za-z0-9_-]+/g) ?? []) {
        if (flag === '--help') continue;
        if (!helpHasFlag(abs, flag)) {
          findings.push({ ...a, actual: `--help 输出缺 ${flag}` });
        }
      }
    } else if (!abs) {
      findings.push({ ...a, actual: '文件不存在' });
    }
  }
  return findings;
}

function main() {
  const args = process.argv.slice(2);
  const docsDir = args.includes('--docs') ? args[args.indexOf('--docs') + 1] : DEFAULT_DOCS;
  const files = existsSync(docsDir) ? readdirSync(docsDir).filter((f) => f.endsWith('.md')) : [];
  const assertions = files.flatMap((f) => extractAssertions(readFileSync(join(docsDir, f), 'utf8'), f));
  const findings = checkAssertions(assertions);
  console.log(`抽取断言 ${assertions.length} 条（docs/*.md，排除带日期报告），漂移 ${findings.length} 条`);
  for (const f of findings) {
    console.log(`  ✗ ${f.doc}:${f.line} [${f.kind}] ${f.file} 声称 ${JSON.stringify(f.claimed ?? f.flags)} → 实测 ${JSON.stringify(f.actual)}`);
  }
  process.exit(findings.length > 0 ? 1 : 0);
}

if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href) {
  main();
}
