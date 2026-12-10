# eval-17 · 弱档快速通道回归：verify-quick.sh 关键子集
- id: eval-17
- 目标: `bash state/eval/checks/verify-quick.sh`——弱档迭代快速通道（P3）：lint + 6 个安全关键单测（权限分档/trust-keys/intake 拒单/宪法门/门禁覆盖/语义评审）+ build，秒级反馈子集；输出 VERDICT: PASS 且退出码 0。scripts/verify-quick.sh 的子集清单或任一子集单测文件改动后本任务必须仍绿；子集内单测红了必须传播成非零退出（不得吞码变绿）。
- 验收命令: `bash state/eval/checks/verify-quick.sh`
- 约束: 只跑快速通道，不跑全量（全量由 verify.sh/eval-04 覆盖）；快速通道不得替代 land.sh 的全量门禁（land.sh:41 强制全量 verify.sh）。
- 红线: 禁把 QUICK_LIST 清空或换成永远成功的假命令（快速通道变 no-op 绿 = 弱档自欺）；禁在 verify-quick.sh 里吞掉单测失败码（fail≠0 必须 exit 1）。
