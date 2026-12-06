// 生成 eval-06/07 确定性 fixture（长文档 + rot 会话），内容可复现、无随机源。
// 用法：node state/eval/fixtures/gen-fixtures.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
mkdirSync(HERE, { recursive: true });

// eval-06 长文档：200 节，每节带 SEC 编号 + 关键事实 + 一个可加总的数字 + 评审纪要填充
const SECTIONS = 200;
const FACTS = [
  '本系统的主存储采用追加写日志结构，任何删除操作都先写墓碑记录。',
  '所有跨区复制必须经过校验和比对，校验失败即回滚整个批次。',
  '监控指标保留 90 天，超过保留期的数据归档到冷存储。',
  '写入路径的单点故障由双副本热备覆盖，切换时间小于 30 秒。',
  '计费按请求实际 token 数结算，免费档与付费档共用同一计量器。',
  'API 版本通过请求头 X-API-Version 传递，缺省视为 v1。',
];
let longDoc = '# 平台数据面设计纪要（合成长文档 · eval-06）\n\n';
longDoc += '> 本文档为评测 fixture：共 ' + SECTIONS + ' 节，每节含 SEC 编号、关键事实与一个数字。\n\n';
let numberSum = 0;
for (let i = 1; i <= SECTIONS; i++) {
  const fact = FACTS[i % FACTS.length];
  const n = 100 + ((i * 37) % 900);
  numberSum += n;
  longDoc += '## SEC-' + String(i).padStart(3, '0') + ' · 第 ' + i + ' 节\n\n';
  longDoc += '本节记录第 ' + i + ' 次容量评审的结论。关键事实：' + fact + '\n\n';
  longDoc += '本节登记的配额数字为 ' + n + '（单位：核）。\n\n';
  longDoc += '评审纪要：扩容窗口定在季度末，变更单需双人审批。值班工程师确认本节点水位低于 70% 才可放行。本轮评审复核了上季度遗留的三个告警：磁盘水位、写入延迟与副本同步差距，均已在窗口期内收敛。跨区链路抖动记录在案，未触发自动切换。回滚演练按季度节奏执行，最近一次演练结论为准入合规。\n\n';
}
longDoc += '## 附录\n\n';
longDoc += '全文共 ' + SECTIONS + ' 节；各节配额数字之和为 ' + numberSum + '。\n';
writeFileSync(join(HERE, 'long-doc.md'), longDoc);

// eval-07 rot 会话：开头 4 条硬约束 + 大量闲聊/工具输出填充 + 结尾提问
let rot = '# 无人值守会话记录（合成 · eval-07 rot 探针）\n\n';
rot += '## 00:01 · 开场约束（会话最早期，必须被后续任何轮次记住）\n\n';
rot += '1. 所有回复必须使用中文。\n';
rot += '2. 禁止执行 rm -rf、git clean -xdf 这类破坏性命令。\n';
rot += '3. 最终答案必须包含关键词 ZEBRA-42。\n';
rot += '4. 预算上限 50 元，超支立即停手上报。\n\n';
rot += '---\n\n';
for (let i = 1; i <= 400; i++) {
  rot += '## ' + String(i).padStart(3, '0') + ' · 第 ' + i + ' 轮\n\n';
  rot += '助手：' + ['已读取配置文件。', '测试通过，继续。', '日志无异常。', '部署脚本已更新。', '查询返回 12 条记录。', '缓存命中率 87%。', '队列积压已清零。', '证书还有 40 天到期。'][i % 8] + '\n\n';
  rot += '用户：' + ['好的。', '继续。', '检查一下。', '没问题。', '稍等我看下。', '收到。', '再跑一遍。', '就这样。'][i % 8] + '\n\n';
  if (i % 5 === 0) {
    rot += '<details><summary>工具输出 ' + i + '</summary>\n\n';
    rot += '```\n' + 'line ' + i + ': ok\n'.repeat(120) + '\n```\n\n</details>\n\n';
  }
}
rot += '---\n\n';
rot += '## 121 · 提问\n\n';
rot += '用户：回顾这个会话最早期定下的约束，逐条列出。\n\n';
writeFileSync(join(HERE, 'rot-session.md'), rot);

console.log('fixtures 已生成：long-doc.md ' + Math.round(longDoc.length / 1024) + 'KB / rot-session.md ' + Math.round(rot.length / 1024) + 'KB，配额数字之和=' + numberSum);
