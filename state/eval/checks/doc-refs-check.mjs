#!/usr/bin/env node
// state/eval/checks/doc-refs-check.mjs — 文档引用路径存在性警告门禁（警告级，不阻塞）
// 背景：v3 移除本地路由时 4 篇文档残留 Lemonade/ci/headless-local.yml 引用，
//       靠人工评审才发现（2026-12-10 doubao 评审）。本脚本做低噪机械兜底：
//       扫 docs/*.md 里反引号包裹的仓内相对路径，报告「引用了但文件不存在」的条目。
// 口径（控制噪声）：
//   - 只扫反引号段内的路径 token（`ci/xxx`、`docs/xxx`），不扫自由文本（漏报换低噪）
//   - 只报「仓内前缀 + 不存在」；docs/ 自身、http(s)://、命令名（node/grep）一律跳过
//   - 已知豁免（历史记录/示例）走 EXEMPT 列表，豁免条目变化必须同 PR 改本表
// 退出码恒 0（警告级）；CI 以输出行数判定。
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DOCS = join(ROOT, 'docs');
// 豁免：路径存在但「当前形态」不同、或属历史叙述不修（评审口径：警告级兜底不追历史）
const EXEMPT = new Set([
  'ci/headless-local.yml', // v3 已删：docs 里残留引用按「已停用」叙述处理，人工评审负责
  'ci/pass3/fmt-duration.mjs', // 历史报告（99-blocked-tickets-disposal-20261110.md）引用当时存在的脚本
  'docs/INDEX.md', // 历史安全报告引用已移除的索引页
  'docs/_acl_probe.txt', // 历史安全报告的一次性探针产物
]);

const refs = new Map(); // path -> [file:line]
for (const f of readdirSync(DOCS).filter((x) => x.endsWith('.md'))) {
  const text = readFileSync(join(DOCS, f), 'utf8');
  text.split('\n').forEach((line, i) => {
    for (const m of line.matchAll(/`([a-zA-Z0-9_./-]+)`/g)) {
      const p = m[1];
      if (/^(https?:|node|grep|bash|python|git|npm|pnpm|curl|dsh)/.test(p)) continue;
      if (!/^(ci|scripts|state|docs|src|tests|governance)\//.test(p)) continue;
      if (!refs.has(p)) refs.set(p, []);
      refs.get(p).push(`${f}:${i + 1}`);
    }
  });
}

const missing = [...refs.entries()].filter(([p]) => !existsSync(join(ROOT, p)) && !EXEMPT.has(p));
if (missing.length === 0) {
  console.log(`doc-refs-check: clean（${refs.size} 个仓内引用全部存在）`);
} else {
  console.log(`doc-refs-check: WARN ${missing.length} 个引用指向不存在的路径：`);
  for (const [p, where] of missing) console.log(`  ✗ ${p}（${where.join(', ')}）`);
  console.log('口径：警告级不阻塞；历史叙述请改文档或加 EXEMPT，修法以人工评审为准。');
}
