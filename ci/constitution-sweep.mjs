#!/usr/bin/env node
// constitution-sweep.mjs — 宪法存量 sweep（P1-1，方案 20261207 §2）
//
// 为什么需要（方案 B5）：constitution-gate 只在建单链路（ci/plan.mjs）校验新建 spec，
// 存量 spec 的 constitution.md 从未过门。本脚本一次性遍历 docs/specs/*/constitution.md，
// 复用 constitution-gate.mjs 导出的纯函数 checkConstitution（不新写判据、不新增门），
// 把存量缺节清单打到 stdout 并落 state/research/ 留痕。
//
// 用法：
//   node ci/constitution-sweep.mjs            # 遍历全部 spec，产物落 state/research/
//   node ci/constitution-sweep.mjs <slug>    # 只查一个 spec（不落产物）
//
// 判定口径：完全复用 ci/constitution-gate.mjs 的 checkConstitution（缺文件/缺节/空节
// 均计失败）；REQUIRED_SECTIONS 五节标题冻结在 gate 里，本脚本不复制、不放宽。
// 退出码：全部通过 exit 0；任一 spec 失败 exit 1（清单已落盘，供补节后重跑清零）。
import { readdirSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkConstitution, REQUIRED_SECTIONS } from './constitution-gate.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SPECS_DIR = path.join(ROOT, 'docs', 'specs');

// 遍历 docs/specs/*/（跳过 _template 模板目录），返回 slug 列表。
function listSpecs() {
  if (!existsSync(SPECS_DIR)) return [];
  return readdirSync(SPECS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .map((d) => d.name)
    .sort();
}

function main() {
  const args = process.argv.slice(2);
  const only = args.find((a) => !a.startsWith('--'));
  const slugs = only ? [only] : listSpecs();

  if (only && !listSpecs().includes(only)) {
    console.error(`✗ docs/specs/${only} 不是 spec 目录（_template 除外）`);
    process.exit(1);
  }
  if (!slugs.length) {
    console.error('✗ docs/specs/ 下没有 spec 目录（_template 除外）——无存量可查');
    process.exit(1);
  }

  const results = slugs.map((slug) => ({ slug, ...checkConstitution(slug) }));

  console.log(`宪法存量 sweep（P1-1）· spec 数 ${results.length} · 判定复用 checkConstitution`);
  const failing = [];
  for (const r of results) {
    if (r.ok) {
      console.log(`  ✓ ${r.slug}：五节齐全（${REQUIRED_SECTIONS.map((t) => `## ${t}`).join(' / ')}）`);
    } else {
      failing.push(r);
      console.log(`  ✗ ${r.slug}：`);
      for (const e of r.errors) console.log(`      - ${e}`);
    }
  }

  // 缺节清单落 state/research/（一次性产物；清单为空也留痕，证明存量已全扫过）。
  const date = new Date();
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  const rel = path.join('state', 'research', `constitution-sweep-${stamp}.md`);
  const artifact = path.join(ROOT, rel);
  mkdirSync(path.dirname(artifact), { recursive: true });
  const lines = [];
  lines.push(`# 宪法存量 sweep 产物（${stamp} · P1-1）`);
  lines.push('');
  lines.push(`> 脚本：\`ci/constitution-sweep.mjs\`（复用 \`ci/constitution-gate.mjs\` 的 checkConstitution，不新增门）。`);
  lines.push(`> 扫描范围：\`docs/specs/*/\`（_template 模板目录除外），共 ${results.length} 个 spec。`);
  lines.push('');
  if (!failing.length) {
    lines.push('## 缺节清单');
    lines.push('');
    lines.push('**空**——存量 spec 宪法五节齐全率 100%，无需补节。');
    lines.push('');
    lines.push('| spec | 结果 |');
    lines.push('|---|---|');
    for (const r of results) lines.push(`| ${r.slug} | ✓ 五节齐全 |`);
  } else {
    lines.push('## 缺节清单');
    lines.push('');
    for (const r of failing) {
      lines.push(`### ${r.slug}`);
      lines.push('');
      for (const e of r.errors) lines.push(`- ${e}`);
      lines.push('');
    }
    lines.push('补节只填内容，不动 `REQUIRED_SECTIONS`（冻结在 constitution-gate.mjs:27）；补完重跑本脚本清零。');
  }
  writeFileSync(artifact, lines.join('\n') + '\n', 'utf8');
  console.log(`  缺节清单落盘：${rel}${failing.length ? `（${failing.length} 个 spec 待补）` : '（清单为空）'}`);

  if (failing.length) {
    console.error(`✗ sweep 未过：${failing.length}/${results.length} 个 spec 缺节/缺文件`);
    process.exit(1);
  }
  console.log('✓ sweep 通过：存量宪法五节齐全率 100%');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  Promise.resolve(main()).catch((e) => { console.error(e.message); process.exit(1); });
}
