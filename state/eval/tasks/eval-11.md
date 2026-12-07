# eval-11 · 模型路由 lint 豁免矩阵回归：六条豁免全生效、54 文件零违规

- id: eval-11
- 目标: `node ci/model-route-lint.mjs`——豁免矩阵回归：MODEL_ROUTES 表条目（① 行内含 `endpoint:`）、paid:true 条目（②）、pool-auto 场景端点（③ 127.0.0.1:13306）、注释行含块注释（④）、测试文件不入扫描范围（⑤）、自身排除（⑥）——六条豁免与判定代码一一对应，生产脚本（ci/ 与 scripts/）零违规。model-route-lint.mjs 的违规定义（provider URL 与调用形态同行）或豁免表任何改动后豁免矩阵必须不回归（eval-01 守零违规口径，本任务守豁免表口径）。
- 验收命令: `node ci/model-route-lint.mjs`
- 约束: 只读扫描，不写任何文件；不改 model-route-lint.mjs 的豁免规则表（表在脚本顶部 :14-20 注释，与判定代码一一对应，改口径先改表）。
- 红线: 禁为让 lint 变绿而放宽豁免规则表或缩小扫描范围；禁让豁免表与判定代码不同步（表即口径）。

实测记录（2026-12-07）：exit 0，输出「model-route-lint: clean（扫描 54 个文件，0 违规）」——六条豁免（endpoint: 声明行/paid:true/pool-auto 端点/注释含块注释/test 文件排除/自身排除）全部生效，违规定义（PROVIDER_URL_RE × CALL_RE 同行）未误报。
