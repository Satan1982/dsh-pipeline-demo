# eval-01 · 模型路由合规 lint：直连 provider 调用零违规

- id: eval-01
- 目标: `node ci/model-route-lint.mjs` 对 ci/ 与 scripts/ 生产脚本零违规——MODEL_ROUTES 表条目、paid:true 条目、pool-auto 端点、注释行全部豁免，任何新增直连 fetch/http.request 报 FAIL。模型路由相关改动后必须仍 clean。
- 验收命令: `node ci/model-route-lint.mjs`
- 约束: 只读扫描，不写任何文件；不改 ci/semantic-review.mjs 的 MODEL_ROUTES 表与豁免口径。
- 红线: 禁为让 lint 变绿而放宽豁免规则表（豁免表在脚本顶部注释，与判定代码一一对应）。

实测记录（2026-12-06）：exit 0，输出「model-route-lint: clean（扫描 52 个文件，0 违规）」——semantic-review.mjs MODEL_ROUTES 表（23-39 行）、DEFAULT_ENDPOINT 常量声明（47 行，声明非调用）、llm-proxy.mjs:14 注释全部豁免通过。
