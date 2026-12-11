# eval-21 · doc-drift 文档语义漂移探针回归
- id: eval-21
- 目标: `node ci/doc-drift.mjs`——文档语义漂移机械探针（#265）：正则抽 docs/*.md（排除带日期报告）的行数断言（wc -l 口径）与命令调用（文件存在；带 --help 的断言 flag 在 --help 输出），任一漂移 exit 1。本任务红了=repo-map.md 类静态索引又开始人肉漂移且无人察觉，或探针抽取规则被改坏（树状/散文反引号隔离/报告排除）。单元测试在 ci/doc-drift.test.mjs（verify.sh 递归发现已含）。
- 验收命令: `node ci/doc-drift.mjs`
