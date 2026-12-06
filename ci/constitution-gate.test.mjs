import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkConstitution, parseSections, REQUIRED_SECTIONS } from './constitution-gate.mjs';

const FULL = REQUIRED_SECTIONS.map((t) => `## ${t}\n\n- 一条可判定的规则\n`).join('\n');

// 每个用例一个临时 spec 目录，用完即删（不碰仓库真实 docs/specs/）。
// 回调可以是同步或异步：统一包成 Promise再 finally 清理。
function withSpecDir(name, text, fn) {
  const root = path.join(tmpdir(), `constitution-gate-test-${name}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(path.join(root, 'docs', 'specs', name), { recursive: true });
  if (text !== null) writeFileSync(path.join(root, 'docs', 'specs', name, 'constitution.md'), text, 'utf8');
  return Promise.resolve(fn(root)).finally(() => rmSync(root, { recursive: true, force: true }));
}

test('五节齐全且每节有规则条目 → 门通过', () => {
  return withSpecDir('full', FULL, (root) => {
    const r = checkConstitution('full', root);
    assert.equal(r.ok, true);
    assert.deepEqual(r.errors, []);
    assert.equal(r.sections.length, 5);
  });
});

test('宪法文件不存在 → 门拒绝且给出补文件指引', () => {
  return withSpecDir('missing', null, (root) => {
    const r = checkConstitution('missing', root);
    assert.equal(r.ok, false);
    assert.match(r.errors[0], /宪法文件不存在/);
    assert.match(r.errors[0], /constitution\.md/);
  });
});

test('缺「风格约定」一节 → 门拒绝并点名缺节', () => {
  const text = FULL.replace('## 风格约定\n\n- 一条可判定的规则\n', '');
  return withSpecDir('missing-section', text, (root) => {
    const r = checkConstitution('missing-section', root);
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('风格约定')), `错误应点名缺节：${r.errors.join('；')}`);
  });
});

test('某节有标题但没有规则条目 → 门拒绝', () => {
  const text = REQUIRED_SECTIONS.map((t) => (t === '安全红线'
    ? `## ${t}\n\n（待填）\n`
    : `## ${t}\n\n- 规则一条\n`)).join('\n');
  return withSpecDir('empty-section', text, (root) => {
    const r = checkConstitution('empty-section', root);
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('安全红线') && e.includes('规则条目')));
  });
});

test('parseSections：按 ## 分节，- 开头的行算规则，标题外的内容不算', () => {
  const md = '# 标题\n\n> 引言不算节\n\n## 项目宪法\n\n- 规则一\n- 规则二\n\n## 风格约定\n\n普通文字不算规则\n';
  const s = parseSections(md);
  assert.deepEqual(s.map((x) => x.title), ['项目宪法', '风格约定']);
  assert.deepEqual(s[0].rules, ['规则一', '规则二']);
  assert.deepEqual(s[1].rules, []);
});

test('仓库模板自身过门：五节标题与 REQUIRED_SECTIONS 一一对应', () => {
  // 模板与门的口径漂移 = 门永远通过不了（或永远拦不住），这条用例钉住同源。
  const tpl = path.join(process.cwd(), 'docs', 'specs', '_template', 'constitution.md');
  assert.ok(existsSync(tpl), `模板应存在：${tpl}`);
  const s = parseSections(readFileSync(tpl, 'utf8'));
  for (const title of REQUIRED_SECTIONS) {
    const sec = s.find((x) => x.title === title);
    assert.ok(sec, `模板缺节：## ${title}`);
    assert.ok(sec.rules.length > 0, `模板节「${title}」没有规则条目`);
  }
});
