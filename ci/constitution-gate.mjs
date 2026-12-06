#!/usr/bin/env node
// constitution-gate.mjs — 宪法机械评审门（Spec Kit 八步流程的第 0 环）
//
// 为什么需要（2026-12-06 三差距方案 A）：写在提示词里的规则 agent 可以忽略，
// **默认就挡住的门**不能。宪法此前只存在于 AGENTS.md 的人读节里，建单链路
// （ci/plan.mjs）完全不校验它——宪法就成了「有规则、无执行」。本脚本把
// 「docs/specs/<slug>/constitution.md 存在且五节齐全」变成机器可核对的硬门：
// 缺文件或缺节 → exit 1，plan.mjs 据此拒建单。
//
// 用法：
//   node ci/constitution-gate.mjs <slug>      # 校验 docs/specs/<slug>/constitution.md
//   node ci/constitution-gate.mjs --selftest  # 自测：通过/缺文件/缺节/空节四条路径
//
// 判定口径（与 docs/specs/_template/constitution.md 的五节标题一字不差）：
//   ## 项目宪法 / ## 不可违反规则 / ## 风格约定 / ## 安全红线 / ## 评审标准
// 「五节齐全」= 五个标题都在，且每节下面至少有一条 `-` 规则条目。
// 规则条目只认 `-`/`*` 开头的行：模板与样例都这么写，判定口径钉死才有可复现性。
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// 五节标题：改模板标题必须同批改这里，否则门与模板漂移（机械评审同源原则）。
export const REQUIRED_SECTIONS = ['项目宪法', '不可违反规则', '风格约定', '安全红线', '评审标准'];

// 把 markdown 切成 [{ title, rules }]：以 `## ` 标题分节，节内 `-`/`*` 开头的非空行算规则条目。
export function parseSections(md) {
  const sections = [];
  let cur = null;
  for (const line of String(md).split('\n')) {
    const m = /^\s*##\s+(.+?)\s*$/.exec(line);
    if (m) {
      cur = { title: m[1].trim(), rules: [] };
      sections.push(cur);
      continue;
    }
    const t = (cur ? line.trim() : '');
    if (cur && t && /^[-*]\s+/.test(t)) cur.rules.push(t.replace(/^[-*]\s+/, ''));
  }
  return sections;
}

// 校验 docs/specs/<slug>/constitution.md：存在且五节齐全、每节有规则条目。
// 返回 { ok, errors[], sections[] }——不抛异常，供 plan.mjs 与单测直接消费。
export function checkConstitution(slug, root = ROOT) {
  const rel = path.join('docs', 'specs', slug, 'constitution.md');
  const file = path.join(root, rel);
  if (!existsSync(file)) {
    return {
      ok: false,
      errors: [`宪法文件不存在：${rel}（复制 docs/specs/_template/constitution.md 填写）`],
      sections: [],
    };
  }
  let md = '';
  try {
    md = readFileSync(file, 'utf8');
  } catch (e) {
    return { ok: false, errors: [`宪法文件读不出来：${rel}（${e.message}）`], sections: [] };
  }
  const found = parseSections(md);
  const errors = [];
  for (const title of REQUIRED_SECTIONS) {
    const sec = found.find((s) => s.title === title);
    if (!sec) {
      errors.push(`缺节：## ${title}`);
      continue;
    }
    if (sec.rules.length === 0) errors.push(`节「${title}」有标题但没有规则条目`);
  }
  return { ok: errors.length === 0, errors, sections: found };
}

// --selftest：四条路径各造一个临时 spec 目录实测（通过 / 缺文件 / 缺节 / 空节）。
// 纯文件操作不起子进程，受限沙箱里也能跑（与 verify.sh 的 EPERM 预检无关）。
function selftest() {
  const base = path.join(tmpdir(), 'constitution-gate-selftest');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });

  const full = REQUIRED_SECTIONS.map((t) => `## ${t}\n\n- 一条可判定的规则\n`).join('\n');
  const cases = [
    {
      name: '五节齐全且每节有规则 → 通过',
      slug: 'ok-spec',
      text: full,
      expectOk: true,
    },
    {
      name: '宪法文件不存在 → 拒',
      slug: 'missing-file',
      text: null,
      expectOk: false,
    },
    {
      name: '缺「风格约定」一节 → 拒',
      slug: 'missing-section',
      text: full.replace('## 风格约定\n\n- 一条可判定的规则\n', ''),
      expectOk: false,
    },
    {
      name: '「评审标准」节有标题没规则 → 拒',
      slug: 'empty-section',
      text: REQUIRED_SECTIONS.map((t) => (t === '评审标准'
        ? `## ${t}\n\n（本节待填）\n`
        : `## ${t}\n\n- 规则一条\n`)).join('\n'),
      expectOk: false,
    },
  ];

  for (const c of cases) {
    const dir = path.join(base, 'docs', 'specs', c.slug);
    mkdirSync(dir, { recursive: true });
    if (c.text !== null) writeFileSync(path.join(dir, 'constitution.md'), c.text, 'utf8');
    const r = checkConstitution(c.slug, base);
    assert.equal(r.ok, c.expectOk, `${c.name}：期望 ok=${c.expectOk} 实际 ${r.ok}（${r.errors.join('；')}）`);
    if (!c.expectOk) assert.ok(r.errors.length > 0, `${c.name}：失败却没给原因`);
    console.log(`  ✓ ${c.name}`);
  }
  rmSync(base, { recursive: true, force: true });
  console.log('SELFTEST PASS（4/4 路径）');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) return selftest();
  const slug = args.find((a) => !a.startsWith('--'));
  if (!slug) {
    console.error('用法：node ci/constitution-gate.mjs <spec-slug> | --selftest');
    process.exit(1);
  }
  const r = checkConstitution(slug);
  if (r.ok) {
    console.log(`✓ 宪法齐全：${REQUIRED_SECTIONS.map((t) => `## ${t}`).join(' / ')}`);
    return;
  }
  console.error('✗ 宪法门未过：');
  for (const e of r.errors) console.error(`  - ${e}`);
  console.error(`  补 docs/specs/${slug}/constitution.md（模板：docs/specs/_template/constitution.md）`);
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // main 可能同步（--selftest 纯文件操作）也可能留扩展位，统一包 Promise 再 catch。
  Promise.resolve(main()).catch((e) => { console.error(e.message); process.exit(1); });
}
