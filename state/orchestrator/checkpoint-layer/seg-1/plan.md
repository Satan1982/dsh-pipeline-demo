# checkpoint-layer seg-1 方案（方案外包变体）

## 段目标

为 CODE 仓设计「长会话检查点/断点续跑层」工具的实现方案，工具：`ci/checkpoint.mjs`——
- `write`：会话状态外置（目标/已验证事实/死路清单/下一步/验收命令+上次 exit code）原子写盘到 `state/orchestrator/checkpoints/<slug>.md`
- `resume`：新会话从检查点接，打印续跑简报（已完成/已验证事实/死路勿重试/下一步/验收命令状态）
- `list`：列出已有检查点

**方案不写代码，只描述设计、格式、测试与错误路径。**

---

## 1. CLI 命令面

### 1.1 主入口

```bash
node ci/checkpoint.mjs [command] [options]
```

### 1.2 命令与参数

| 命令 | 参数 | 行为 |
|------|------|------|
| `write` | `--slug <slug>`（必填）、`--target <目标>`、`--verified <已验证事实>`、`--dead <死路清单>`、`--next <下一步>`、`--verify <验收命令>`、`--exit <exit code>`（默认 0） | 原子写检查点文件到 `state/orchestrator/checkpoints/<slug>.md` |
| `resume` | `--slug <slug>`（必填） | 从检查点读取并打印续跑简报；非法格式/破坏内容导致 exit≠0 |
| `list` | 无 | 列出 `state/orchestrator/checkpoints/` 目录下所有 `.md` 检查点文件 |

### 1.3 选项格式

- 所有值通过命令行参数传递，避免命令注入（用户应自行清洗 `verify` 命令内容）。
- `--exit` 必须是数字；`--verify` 允许多行（用 `\n` 分隔），最终写入时按 `### 验收命令` 段拆分。

---

## 2. 文件格式

### 2.1 目录布局

```
state/orchestrator/
├── checkpoints/
│   └── <slug>.md           # 检查点文件（由 write 创建）
└── checkpoint-layer/
    ├── 00-segments.md      # 段台账（已存在，只读）
    └── seg-1/
        └── plan.md         # 本方案文件
```

### 2.2 检查点文件格式（逐字节级）

**文件名**：`<slug>.md`，存放在 `state/orchestrator/checkpoints/` 目录下。

**文件头**（必须）：
```markdown
# checkpoint: <slug>
# created: <ISO-8601 timestamp, UTC>
# exit: <last exit code>
```

**节结构**（必须）：
- 每节以 `### ` 开头（三级节头，仓库 `parseSections` 只认 `###`）
- 节名必须大写（如 `### 目标`、`### 已验证事实`、`### 死路清单`、`### 下一步`、`### 验收命令`）

**节内容**：
- 每行一条事实或命令（以 `\n` 分隔）
- 验收命令节内部按行拆分，每行一条命令

**完整示例**（`state/orchestrator/checkpoints/T1.md`）：
```markdown
# checkpoint: T1
# created: 2026-12-11T09:00:00Z
# exit: 0

### 目标
跑完 ci/plan.mjs --graph

### 已验证事实
- constitution.md 五节齐全（ci/constitution-gate.mjs T1）
- tasks.md 解析出 3 个任务（id=T1/T2/T3）

### 死路清单
- 误用 `split('|')` 导致 `||` 被截断（ci/plan.mjs L30）

### 下一步
- 实现宪法门与任务解析
- 生成 GitHub issue

### 验收命令
bash -lc "node ci/constitution-gate.mjs T1 && node ci/plan.mjs T1 --graph && echo VERDICT: PASS"
```

**原子写策略**：
- 先写临时文件 `<slug>.tmp.md`
- 写入完成后重命名为 `<slug>.md`
- 任何步骤失败（写入失败/重命名失败）都不应留下半截文件

---

## 3. 实现要点（只读边界，不写代码）

### 3.1 核心模块结构（伪代码）

```javascript
// ci/checkpoint.mjs
import { writeFileSync, readFileSync, renameSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CHECKPOINTS_DIR = join(ROOT, 'state/orchestrator', 'checkpoints');

// 写入检查点（原子）
export function writeCheckpoint({ slug, target, verified, dead, next, verify, exitCode }) { }

// 读取检查点并打印续跑简报
export function resumeCheckpoint({ slug }) { }

// 列出所有检查点
export function listCheckpoints() { }

// 命令行入口（if (process.argv[1] && import.meta.url === pathToFileURL(...))）
export function main() { }
```

### 3.2 辅助函数（伪代码）

```javascript
// 验证 slug 合法性（仅字母数字下划线）
function validateSlug(slug) { }

// 生成文件头
function generateHeader(slug, exitCode) { }

// 生成节内容
function generateSection(name, lines) { }

// 逐字节级写入临时文件 + 重命名
function atomicWrite(filePath, content) { }

// 解析检查点文件（仅用于 resume）
function parseCheckpoint(filePath) { }

// 检查点文件是否被破坏（非法 UTF-8 / 节头格式错误）
function isCheckpointCorrupted(filePath) { }
```

### 3.3 resume 错误路径

- 文件不存在 → exit 1
- 文件非法 UTF-8 → exit 1（破坏内容须让读取抛错，合法 UTF-8 垃圾不触发）
- 缺少必须节（`### 目标`、`### 已验证事实`、`### 死路清单`、`### 下一步`、`### 验收命令`）→ exit 1
- 节头不是 `### ` 开头 → exit 1

---

## 4. 测试清单（≥8 条断言）

### 4.1 write 功能测试

1. **write 正常写检查点**：`node ci/checkpoint.mjs write --slug T1 --target "..." --verified "..." --dead "..." --next "..." --verify "..." --exit 0` → 文件存在且内容正确。
2. **write 原子性**：写入中途进程被 kill → 不应留下半截文件。
3. **write 文件头格式**：`# checkpoint: <slug>`、`# created: <ISO-8601 UTC>`、`# exit: <code>` 三行正确。
4. **write 节头格式**：每节以 `### ` 开头，节名大写。
5. **write 验收命令拆分**：`--verify` 多行 → 每行一条命令，写入时按 `\n` 分隔。

### 4.2 resume 功能测试

6. **resume 正常读**：`node ci/checkpoint.mjs resume --slug T1` → 打印续跑简报，exit 0。
7. **resume 文件不存在**：`--slug nonexistent` → exit 1。
8. **resume 文件破坏（非法 UTF-8）**：向检查点文件注入 NUL 字节 → resume 抛错，exit≠0。
9. **resume 缺少必须节**：删除 `### 目标` 节 → resume exit 1。

### 4.3 list 功能测试

10. **list 列出所有检查点**：`node ci/checkpoint.mjs list` → 列出所有 `.md` 文件，无重复。

### 4.4 辅助功能测试（可选，增强健壮性）

11. **validateSlug**：非法 slug（含空格、标点）→ 抛错。
12. **atomicWrite**：写入失败 → 不应留下半截文件。

---

## 5. 集成说明

### 5.1 与仓库惯例对齐

- 检查点文件格式与仓库 `parseSections` 对齐：只认 `###` 三级节头。
- 不依赖额外包，仅使用 `node:fs` / `node:path` / `node:child_process` / `node:url`。

### 5.2 与 AGENTS.md 对齐

- 验收命令写入时按 `### 验收命令` 段拆分，符合 AGENTS.md §A.1「验收命令」格式。
- `resume` 打印简报时，明确标注「已验证事实 / 死路勿重试」，便于长任务续跑。

### 5.3 与 runbook 10 弱档流水线对齐

- 负向测试（seg-2 预注册）：
  - 破坏手法：向检查点文件注入非法 UTF-8 字节（NUL 字节 0x00）→ resume 必须抛错 exit≠0。
  - 破坏目标：解析路径（`readFileSync` + 结构解析），不是表头/不存在模式。

---

## 6. 错误路径（exit≠0）

| 场景 | 错误信息（示例） | exit code |
|------|------------------|-----------|
| write：`--slug` 缺失 | `Error: --slug is required` | 1 |
| write：非法 slug | `Error: slug must be alphanumeric or underscore only` | 1 |
| write：写入失败 | `Error: failed to write temporary file` | 1 |
| resume：文件不存在 | `Error: checkpoint file not found: T1.md` | 1 |
| resume：非法 UTF-8 | `Error: invalid UTF-8 in checkpoint file` | 1 |
| resume：缺少必须节 | `Error: required section missing: ### 目标` | 1 |
| resume：节头格式错误 | `Error: section header must start with ###` | 1 |
| list：目录读取失败 | `Error: failed to read checkpoints directory` | 1 |

---

## 7. 验收命令（eval-20）

本方案文件落盘后，验收命令为：

```bash
node ci/checkpoint.mjs list && node ci/checkpoint.mjs resume --slug T1 && echo VERDICT: PASS
```

**说明**：
- `list` 验证工具存在且可列检查点。
- `resume --slug T1` 验证文件格式正确（若文件不存在则 exit≠0）。
- 最终输出 `VERDICT: PASS` 符合 AGENTS.md §2「验收命令最后一行打印 VERDICT: PASS」规则。

---

## 8. 文件清单

本段新增文件：
- `state/orchestrator/checkpoint-layer/seg-1/plan.md`（本方案文件）

本段只读文件（不修改）：
- `ci/plan.mjs`（ci 工具结构范式参考）
- `ci/intake-check.mjs`（纯函数 + 启发式判定风格参考）
- `ci/intake-check.test.mjs`（测试格式参考）
- `state/orchestrator/checkpoint-layer/00-segments.md`（段台账）
- `scripts/verify.sh`（门禁入口）
- `scripts/test-baseline.txt`（基线）
- `state/eval/run-eval.mjs`（评测入口）
- `ci/constitution-gate.mjs`（宪法门参考）

---

## 9. 约束回顾

- ✅ 只写方案，不写代码
- ✅ 不加依赖（仅使用内置模块）
- ✅ 检查点格式沿用仓库惯例（Markdown + `###` 三级节）
- ✅ 原子写（临时文件 + rename）
- ✅ 方案含 CLI 命令面、文件格式样例（逐字节级）、目录布局、测试清单（≥8 条断言）、eval-20 验收命令、错误路径
- ✅ 方案引用的 文件:行号 必须真实存在（本方案中引用的文件均为已存在文件）
