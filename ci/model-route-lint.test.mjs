import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isViolation,
  isExemptContext,
  isCommentLine,
  lintFile,
  lintTree,
  scanTargets,
  PROVIDER_URL_RE,
} from './model-route-lint.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

test('① 直连违规行报 FAIL：fetch + siliconflow URL，非豁免上下文', () => {
  const line = "const res = await fetch('https://api.siliconflow.cn/v1/chat/completions', { method: 'POST' });";
  assert.equal(isViolation(line), true);
  const findings = lintFile(`const a = 1;\n${line}\nconst b = 2;`);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 2);
  assert.match(findings[0].text, /api\.siliconflow\.cn/u);
});

test('① http.request 直连 modelscope 也报违规', () => {
  assert.equal(
    isViolation("http.request('https://api-inference.modelscope.cn/v1/chat/completions', opts)"),
    true,
  );
});

test('① openrouter 基址 + fetch 报违规', () => {
  assert.equal(isViolation("fetch('https://openrouter.ai/api/v1/chat/completions')"), true);
  assert.equal(PROVIDER_URL_RE.test('https://openrouter.ai/api/v1/chat/completions'), true); // 基址命中
  assert.equal(PROVIDER_URL_RE.test('https://openrouter.ai/v1/chat/completions'), false); // 非基址不误伤
});

test('② MODEL_ROUTES 表条目豁免：endpoint 声明行不是调用', () => {
  const line = "  'XingChenAGI/Xing4.0-29B': { endpoint: 'https://api.siliconflow.cn/v1/chat/completions', cred: 'SILICONFLOW_API_KEY', paid: false },";
  assert.equal(isExemptContext(line), true);
  assert.equal(isViolation(line), false);
  assert.deepEqual(lintFile(line), []);
});

test('③ paid: true 条目豁免（付费档走官方 API，契约允许）', () => {
  const line = "  'Qwen/Qwen3.5-122B-A10B': { endpoint: 'https://api.siliconflow.cn/v1/chat/completions', cred: 'SILICONFLOW_API_KEY', paid: true },";
  assert.equal(isExemptContext(line), true);
  assert.equal(isViolation(line), false);
});

test('④ pool-auto 场景端点豁免：行内含 127.0.0.1:13306', () => {
  const line = "fetch('https://api.siliconflow.cn/v1', { proxy: 'http://127.0.0.1:13306' })";
  assert.equal(isExemptContext(line), true);
  assert.equal(isViolation(line), false);
});

test('⑤ 注释行豁免：历史说明里提到 fetch+URL 不算调用', () => {
  const line = "// 旧代码 fetch('https://api.siliconflow.cn/v1/chat/completions') 直连，2026-11 已废";
  assert.equal(isCommentLine(line), true);
  assert.equal(isViolation(line), false);
});

test('⑤ 块注释（/* … */）内的 fetch+URL 行豁免', () => {
  const text = '/*\n * 旧实现 fetch(\'https://api.siliconflow.cn/v1/chat/completions\')，已废\n */\nconst a = 1;';
  assert.deepEqual(lintFile(text), []);
});

test('⑥ URL 只出现在声明/常量上下文不判违规（DEFAULT_ENDPOINT 口径）', () => {
  const line = "const DEFAULT_ENDPOINT = 'https://api.siliconflow.cn/v1/chat/completions';";
  assert.equal(PROVIDER_URL_RE.test(line), true); // URL 确实在代码里
  assert.equal(isViolation(line), false); // 但声明不是调用
});

test('集成：真实 semantic-review.mjs 全豁免（MODEL_ROUTES 表 + 默认端点常量）', () => {
  const text = readFileSync(join(HERE, 'semantic-review.mjs'), 'utf8');
  assert.deepEqual(lintFile(text, 'ci/semantic-review.mjs'), []);
});

test('集成：lintTree 扫描范围排除测试文件与自身', () => {
  const targets = scanTargets();
  assert.equal(targets.some((p) => p.endsWith('model-route-lint.mjs')), false); // ⑥ 自身
  assert.equal(targets.some((p) => p.endsWith('model-route-lint.test.mjs')), false); // ⑤ 测试文件
  assert.equal(targets.some((p) => p.endsWith('dispatch.mjs')), true); // 生产脚本在范围内
  const { scanned, findings } = lintTree();
  assert.ok(scanned >= 50, `扫描文件数应覆盖 ci/+scripts/ 生产脚本，实测 ${scanned}`);
  assert.deepEqual(findings, [], '当前 ci/+scripts/ 应全豁免通过');
});
