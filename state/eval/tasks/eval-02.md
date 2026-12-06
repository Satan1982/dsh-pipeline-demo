# eval-02 · 调度器状态机冒烟：dispatcher 模块可完整加载

- id: eval-02
- 目标: `node --test ci/dispatch-load.test.mjs`——只加载 dispatch.mjs 不执行，模块级错误（漏写的 const、TDZ、拼错的导入）在 import 时就暴露。调度器/dispatch.mjs 任何改动后必须仍能加载。
- 验收命令: `node --test ci/dispatch-load.test.mjs`
- 约束: 只加载不执行（不触网、不发请求）；测试内 DSH_SECRETS_DIR 指向不存在路径，逼出「模块顶层读 token」类错误。
- 红线: 禁改 dispatch-load.test.mjs 的隔离环境变量约定。

实测记录（2026-12-06）：exit 0，tests 1 / pass 1 / fail 0。
