#!/usr/bin/env node
// witness-cli.mjs — witness 一等公民 CLI（issue #258，2026-12-11 lead 接管实现）
//
// 三个子命令：
//   backfill --from <sha> --to HEAD   按提交范围批量补签（逐提交复用 attestCommit，脏树拒签）
//   verify-segment --chain <f> --base <sha>  分段校验：base→HEAD 每提交必须被 witness 覆盖，断档 exit 1
//   gaps --chain <f>                  列出链上未被 witness 覆盖的提交（只报告不签）
//
// 覆盖判据与 verify.mjs 的 findCover 一致（commit+tree 双匹配），不另起平行实现。
// 私钥：DSH_WITNESS_KEY（路径）或 DSH_SECRETS_DIR + DSH_WITNESS_KEY_ID 组合；不打印密钥内容。

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attestCommit, findCover, readChain, resolveChainFile } from './verify.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// 操作对象 = 当前工作目录（CLI 从仓根跑即仓根；测试用临时仓 cwd 注入）。
const repoDir = process.cwd();

function git(args) {
  return execFileSync('git', args, { cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function resolveKey() {
  if (process.env.DSH_WITNESS_KEY) return { privateKeyPath: process.env.DSH_WITNESS_KEY, keyId: process.env.DSH_WITNESS_KEY_ID ?? null };
  if (process.env.DSH_SECRETS_DIR && process.env.DSH_WITNESS_KEY_ID) {
    return { privateKeyPath: path.join(process.env.DSH_SECRETS_DIR, `${process.env.DSH_WITNESS_KEY_ID}.pem`), keyId: process.env.DSH_WITNESS_KEY_ID };
  }
  return { privateKeyPath: null, keyId: null };
}

function usage() {
  console.error(`用法：
  node ci/trust/witness-cli.mjs backfill --from <sha> --to <ref>   批量补签（脏树拒签）
  node ci/trust/witness-cli.mjs verify-segment --chain <file> --base <sha>   分段校验（断档 exit 1）
  node ci/trust/witness-cli.mjs gaps --chain <file>                列断档（只报告）`);
  process.exit(2);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i];
  }
  return out;
}

// backfill：逐提交 checkout（detached）→ attestCommit → 恢复原 HEAD。
// attestCommit 自带工作树干净检查（脏树拒签，fail-closed）。
function backfill(args) {
  const from = args.from ?? usage();
  const to = args.to ?? 'HEAD';
  const chainFile = resolveChainFile(repoDir);
  const key = resolveKey();
  if (!key.privateKeyPath) { console.error('缺私钥：设置 DSH_WITNESS_KEY 或 DSH_SECRETS_DIR + DSH_WITNESS_KEY_ID'); process.exit(2); }
  const original = git(['rev-parse', 'HEAD']).trim();
  // 分支名也要记：只记 SHA 时 finally 的 checkout --quiet <sha> 会把 HEAD 留在 detached
  // 状态（实测：回填后在其上 git commit 产生悬空提交，main 没前进、push 报 up-to-date）
  const originalBranch = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  const restore = originalBranch === 'HEAD' ? original : originalBranch;
  // 脏树预检（fail-closed，与 attestCommit 同口径）：逐提交 checkout 前先确认工作树干净，
  // 否则第一条 checkout 就抛未捕获异常（实测：未提交的 CLI 改动让整段回填崩在第一个提交）
  if (git(['status', '--porcelain']).trim()) {
    console.error('工作树不干净，拒绝回填（先提交或 stash）——逐提交 checkout 会被 git 中止');
    process.exit(2);
  }
  const range = git(['rev-list', '--reverse', `${from}..${to}`]).trim().split('\n').filter(Boolean);
  if (!range.length) { console.log('范围内无提交'); return; }
  // 幂等：已覆盖的提交跳过（gaps 实测：断档散落在已覆盖提交之间，整段回填会重复签名 28 条）
  const chainRead = readChain(chainFile);
  const entries = chainRead.ok ? chainRead.entries.filter((e) => e && e.commit) : [];
  let ok = 0; const refused = []; let skipped = 0;
  try {
    for (const sha of range) {
      const short = git(['rev-parse', '--short', sha]).trim();
      if (findCover(entries, { commit: sha, tree: git(['rev-parse', `${sha}^{tree}`]).trim() })) {
        skipped++; console.log(`LOG · ${short} 已覆盖，跳过`);
        continue;
      }
      git(['checkout', '--detach', '--quiet', sha]);
      const r = attestCommit({ repoDir, issue: 'system', chainFile, privateKeyPath: key.privateKeyPath, keyId: key.keyId });
      if (r.ok) { ok++; console.log(`LOG ✓ ${short} 已签`); }
      else { refused.push(`${short}: ${r.why}`); console.log(`LOG ✗ ${short} 拒签：${r.why}`); }
    }
  } finally {
    git(['checkout', '--quiet', restore]);
  }
  console.log(`ok= true signed= ${ok} skipped= ${skipped} refused= ${refused.length}`);
  if (refused.length) process.exit(1);
}

// 覆盖判据：复用 findCover（commit+tree 双匹配）——与 verify.mjs --head 完全一致。
function uncoveredIn(chain, baseSha, headSha) {
  const read = readChain(chain);
  if (!read.ok) { console.error(`链读不了：${read.error}`); process.exit(2); }
  const entries = read.entries.filter((e) => e && e.commit);
  const inRange = git(['rev-list', `${baseSha}..${headSha}`]).trim().split('\n').filter(Boolean);
  return inRange.filter((sha) => !findCover(entries, { commit: sha, tree: git(['rev-parse', `${sha}^{tree}`]).trim() }));
}

function verifySegment(args) {
  const chain = args.chain ?? usage();
  const base = args.base ?? usage();
  const head = git(['rev-parse', 'HEAD']).trim();
  const gaps = uncoveredIn(chain, base, head);
  if (gaps.length) {
    console.error(`断档 ${gaps.length} 个提交（base=${base.slice(0, 8)}..HEAD）：`);
    for (const g of gaps) console.error(`  ${g.slice(0, 12)} 未覆盖`);
    process.exit(1);
  }
  console.log(`段完整：${base.slice(0, 8)}..${head.slice(0, 8)} 全部被 witness 覆盖`);
}

function gaps(args) {
  const chain = args.chain ?? usage();
  const read = readChain(chain);
  if (!read.ok) { console.error(`链读不了：${read.error}`); process.exit(2); }
  const entries = read.entries.filter((e) => e && e.commit);
  const all = git(['rev-list', '--all']).trim().split('\n').filter(Boolean);
  const missing = all.filter((sha) => !findCover(entries, { commit: sha, tree: git(['rev-parse', `${sha}^{tree}`]).trim() }));
  console.log(`链上未覆盖提交：${missing.length}`);
  for (const m of missing.slice(0, 50)) console.log(`  ${m.slice(0, 12)}`);
}

const [cmd, ...rest] = process.argv.slice(2);
const args = parseArgs(rest);
if (cmd === 'backfill') backfill(args);
else if (cmd === 'verify-segment') verifySegment(args);
else if (cmd === 'gaps') gaps(args);
else usage();
