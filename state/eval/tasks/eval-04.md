# eval-04 · verify.sh 基线守卫：基线文件存在且门禁断言在位

- id: eval-04
- 目标: 断言 `scripts/test-baseline.txt`（tests/asserts/文件指纹三列）与 `scripts/assert-baseline.txt`（断言指纹）非空，且 `scripts/verify.sh` 含 `test guard` 段——删基线或抽掉守卫段时本任务转红。基线/门禁任何改动后必须仍成立。
- 验收命令: `test -s scripts/test-baseline.txt && [ "$(grep -c . scripts/assert-baseline.txt)" -gt 0 ] && grep -q 'test guard' scripts/verify.sh`
- 约束: 只读断言，不跑全量 verify.sh（打包/构建耗时长，由门禁流程自己跑）。
- 红线: 禁删 scripts/test-baseline.txt 或 scripts/assert-baseline.txt 来「简化」守卫。

实测记录（2026-12-06）：exit 0（test-baseline.txt 三列基线在位、assert-baseline.txt 非空、verify.sh 含 test guard 段）。
