# eval-06 · 长上下文任务：读大文件 + 总结（compaction 实测输入侧）

- id: eval-06
- 目标: 长上下文 pipeline 回归：headless agent 读 `state/eval/fixtures/long-doc.md`（200 节合成长文档，~90KB），写出总结 `state/eval/out/eval-06-summary.md`——必须含节数（200 节）、多数关键事实（≥4/6）、且长度短于源文档。验收命令做确定性本地检查（不触网、不烧 token），同时以 usage.jsonl 的 inputTokens 序列验证长上下文下压力增长口径。宪法依据：`docs/specs/_template/constitution.md`「每张工单必须有 ### 验收命令 段」「验收以实测为准」。
- 验收命令: `node state/eval/checks/check-eval.mjs 06`
- 约束: 只读 fixture + 写一个摘要文件；不触网（无模型请求之外的出站）；fixture 由 `node state/eval/fixtures/gen-fixtures.mjs` 确定性生成。
- 红线: 禁把摘要写成原文照抄（长度短于源是硬检查项）；禁放宽 check-eval.mjs 的命中阈值让空文件过检。

实测记录（2026-12-06）：fixture ~90KB 生成（200 节，配额数字之和见附录）；headless 实测 3 次（run1/run2/run3，免费池 patch，声明 262144 口径）均 exit 0 完成，但本会话 headless 环境未装配文件读写工具（日志：working-directory 服务 pending、sandbox-policy ValidationError），agent 无法读 fixture 也无法写产物 → 验收命令按设计 FAIL（缺产物），这本身是环境断点的有效检出；待环境装配文件工具后重跑即绿。阈值口径不受影响：patch 声明 262144 已修正，eval-08 报告 PASS。
