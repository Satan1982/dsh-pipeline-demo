# eval-24 · dispatch 单实例守卫冒烟：常驻调度器存在时直接退出
- id: eval-24
- 目标: `node ci/dispatch.mjs --dry-run`——调度器启动守卫冒烟：常驻调度器已在跑时（真实生产常态）dispatch 必须直接退出 exit 0，不重复拉起第二个实例（双开=两个进程同时领 issue、写同一批 worktree）。本任务红了等于「单实例锁失效，双开无人拦」。
- 验收命令: `node ci/dispatch.mjs --dry-run`
- 约束: 只跑冒烟（本机常驻调度器存在即走守卫路径）；不改 dispatch.mjs 的单实例判定。
