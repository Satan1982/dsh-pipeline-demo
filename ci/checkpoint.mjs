// 长会话检查点/断点续跑层（issue #264）。
//
// 为什么不是协议自律：9h+ 长会话的上下文压缩全靠摘要续命，摘要会腐化；
// 检查点把「目标/已验证事实/死路清单/下一步/验收命令」外置成文件，新会话从
// 文件接而不是从对话记忆接——断点恢复以文件为准。
//
// 纯函数 export + main 守卫（ci/plan.mjs L220 惯例）；原子写（tmp+rename），
// 中途失败不留半截文件；恢复读取显式检测 NUL 字节（node 的 utf8 解码不抛错）。
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CHECKPOINTS_DIR = join(ROOT, 'state', 'orchestrator', 'checkpoints');
const REQUIRED_SECTIONS = ['目标', '已验证事实', '死路清单', '下一步', '验收命令'];
// Windows 保留设备名：--slug con 会在写文件时以难读错误失败，入口就拒。
const RESERVED_SLUGS = new Set([
  'con', 'prn', 'aux', 'nul',
  ...Array.from({ length: 9 }, (_, i) => `com${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `lpt${i + 1}`),
]);

// slug 只许字母数字下划线：文件名注入面（../、空格、扩展名 tricks 全挡）。
export function validateSlug(slug) {
  if (typeof slug !== 'string' || !/^[A-Za-z0-9_-]+$/.test(slug)) {
    throw new Error(`slug 必须是字母数字下划线组合：${JSON.stringify(slug)}`);
  }
  if (RESERVED_SLUGS.has(slug.toLowerCase())) {
    throw new Error(`slug 是 Windows 保留名：${JSON.stringify(slug)}`);
  }
}

export function checkpointPath(slug) {
  validateSlug(slug);
  return join(CHECKPOINTS_DIR, `${slug}.md`);
}

// --verify 多行（\n 分隔）按行拆；空行丢弃；同样拒 ### 开头。
export function splitVerify(verify) {
  return String(verify ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map(contentLine);
}

// 用户内容不得以 ### 开头：否则会被解析器当节头，节结构被注入/截断。
function contentLine(s) {
  const line = String(s ?? '');
  if (/^###\s/.test(line)) {
    throw new Error(`内容行不得以 ### 开头（会被当节头）：\n${line}`);
  }
  return line;
}

export function buildCheckpoint({ slug, target, verified, dead, next, verify, exitCode = 0 }) {
  validateSlug(slug);
  const now = new Date().toISOString();
  const lines = [
    `# checkpoint: ${slug}`,
    `# created: ${now}`,
    `# exit: ${exitCode}`,
    '',
    '### 目标',
    ...String(target ?? '').split('\n').filter((l) => l.trim()).map(contentLine),
    '',
    '### 已验证事实',
    ...String(verified ?? '').split('\n').filter((l) => l.trim()).map(contentLine),
    '',
    '### 死路清单',
    ...String(dead ?? '').split('\n').filter((l) => l.trim()).map(contentLine),
    '',
    '### 下一步',
    ...String(next ?? '').split('\n').filter((l) => l.trim()).map(contentLine),
    '',
    '### 验收命令',
    ...splitVerify(verify),
    '',
  ];
  return lines.join('\n');
}

// 原子写：随机 tmp 名（防同 slug 并发互踩与 symlink 预置劫持）＋ rename。
// rename 在 POSIX 同目录内原子；Windows 上目标被占用（读方/杀软）时 renameSync 抛
// EPERM/EBUSY——失败即删 tmp 再抛：目标文件永远不会半截，tmp 残留也清掉。
export function atomicWrite(filePath, content) {
  const tmp = `${filePath}.${randomUUID()}.tmp`;
  writeFileSync(tmp, content, 'utf8');
  try {
    renameSync(tmp, filePath);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

export function writeCheckpoint({ slug, target, verified, dead, next, verify, exitCode }) {
  const file = checkpointPath(slug);
  mkdirSync(dirname(file), { recursive: true });
  atomicWrite(file, buildCheckpoint({ slug, target, verified, dead, next, verify, exitCode }));
  return file;
}

// NUL 字节检测：node 的 utf8 解码把坏字节替换成 U+FFFD 不抛错，检查点层
// 必须显式检测（否则破坏的文件会被当合法内容读走——负向测试的靶心）。
export function isCorrupted(content) {
  return Buffer.isBuffer(content) ? content.includes(0) : Buffer.from(content, 'utf8').includes(0);
}

// 解析检查点：节头只认 ### 三级（仓库 parseSections 口径），必须节缺一即拒。
export function parseCheckpoint(content) {
  if (isCorrupted(content)) {
    throw new Error('检查点文件含非法字节（NUL）——内容被破坏，拒绝读取');
  }
  const text = String(content);
  const sections = {};
  let current = null;
  for (const line of text.split('\n')) {
    const m = /^###\s+(.+?)\s*$/.exec(line);
    if (m) { current = m[1]; sections[current] = []; continue; }
    if (current) sections[current].push(line);
  }
  for (const name of REQUIRED_SECTIONS) {
    if (!sections[name]) {
      throw new Error(`检查点缺必须节：### ${name}`);
    }
  }
  return sections;
}

export function resumeCheckpoint({ slug }) {
  const file = checkpointPath(slug);
  if (!existsSync(file)) {
    throw new Error(`检查点不存在：${file}`);
  }
  const content = readFileSync(file);
  const sections = parseCheckpoint(content);
  const header = content.toString('utf8').split('\n').slice(0, 3).join('\n');
  const brief = [
    header,
    '',
    '## 续跑简报',
    '',
    '### 目标',
    ...sections['目标'],
    '',
    '### 已验证事实（勿重复验证）',
    ...sections['已验证事实'],
    '',
    '### 死路（勿重试）',
    ...sections['死路清单'],
    '',
    '### 下一步',
    ...sections['下一步'],
    '',
    '### 验收命令与上次状态',
    ...sections['验收命令'].map((c) => `- ${c}`),
    '',
  ].join('\n');
  return brief;
}

export function listCheckpoints() {
  if (!existsSync(CHECKPOINTS_DIR)) return [];
  return readdirSync(CHECKPOINTS_DIR)
    .filter((f) => f.endsWith('.md') && !f.endsWith('.tmp'))
    .sort()
    .map((f) => f.replace(/\.md$/, ''));
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new Error(`--${key} 缺少值（下一项不是值或没有下一项）`);
      }
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  try {
    if (cmd === 'write') {
      const { slug } = args;
      if (!slug) throw new Error('--slug 必填');
      let exitCode = 0;
      if (args.exit !== undefined) {
        exitCode = Number(args.exit);
        if (!Number.isInteger(exitCode)) throw new Error(`--exit 必须是整数：${JSON.stringify(args.exit)}`);
      }
      const file = writeCheckpoint({
        slug,
        target: args.target,
        verified: args.verified,
        dead: args.dead,
        next: args.next,
        verify: args.verify,
        exitCode,
      });
      console.log(`written: ${file}`);
    } else if (cmd === 'resume') {
      const { slug } = args;
      if (!slug) throw new Error('--slug 必填');
      console.log(resumeCheckpoint({ slug }));
    } else if (cmd === 'list') {
      for (const s of listCheckpoints()) console.log(s);
    } else {
      console.error('用法：node ci/checkpoint.mjs write --slug <s> [--target ...] [--verified ...] [--dead ...] [--next ...] [--verify ...] [--exit N] | resume --slug <s> | list');
      process.exit(1);
    }
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  }
}

if (process.argv[1]) {
  // realpath 对齐：经 symlink/junction 启动时 argv[1] 与 import.meta.url 不等会静默不执行。
  let arg1 = process.argv[1];
  try {
    arg1 = realpathSync(arg1);
  } catch {
    // 拿不到 realpath 时退回原样比对
  }
  if (import.meta.url === pathToFileURL(arg1).href) {
    main();
  }
}
