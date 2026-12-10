# eval-12 · 文档引用路径存在性警告门禁：低噪兜底（警告级不阻塞）
- id: eval-12
- 目标: `node state/eval/checks/doc-refs-check.mjs`——文档漂移机械兜底回归：扫 docs/*.md 反引号段内仓内相对路径（ci/ scripts/ state/ docs/ src/ tests/ governance/ 前缀），报告「引用但不存在」的条目；已知历史/已停用引用走 EXEMPT 表；退出码恒 0（警告级）。doc-refs-check.mjs 的扫描前缀、EXEMPT 表或仓内文档引用任何改动后本任务必须仍输出 clean 或仅 EXEMPT 内条目。
- 验收命令: `node state/eval/checks/doc-refs-check.mjs`
