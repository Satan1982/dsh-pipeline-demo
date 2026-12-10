# eval-19 · verify.sh 门禁自身回归：等价性守卫必须拦「清单漏目录」
- id: eval-19
- 目标: `bash scripts/verify.sh`——门禁脚本自身回归（2026-12-11 系统性修复：TEST_FILES 从手写目录清单改为与 node --test 隐式发现同规则的递归发现，ci/ 任意子目录的测试自动入清单；等价性守卫隐式=显式 565 保留为兜底）。本任务红了=门禁漏跑测试或基线漂移未 bless。任何改动 verify.sh 发现规则/基线口径后本任务必须仍绿；红了等于「门禁裸奔」。
- 验收命令: `bash scripts/verify.sh`
