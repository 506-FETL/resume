---
name: review-animations
description: 修改或审查 GResume 交互动效后，检查状态切换、打断、回焦和减少动效。仅在出现性能症状时深入分析帧耗时。
metadata:
  upstream: emilkowalski/skills
  reviewed-upstream: skills/improve-animations@f5ea3bc7340940483154e298c5c30905bad43b94
---

# 动效审查

先对照 [项目动效约定](../../../AGENTS.md#动效与弹层) 和 [公共预设](../../../src/lib/motion.ts)，再从触发操作跟到可继续操作的终态。按影响范围选用 [检查项](STANDARDS.md)。

- 核对位置、速度和先后顺序是否能解释状态变化。进入和退出可以使用不同曲线，退出可用 `TRANSITION.exit`。不要按固定毫秒数、使用频率或单个 CSS 属性判错。
- 在实际页面检查正常使用和中途反向操作。覆盖相关的桌面、手机、键盘和运行中切换减少动效的路径。沿用仓库的 CDP 验收方式。
- 只报告有证据的问题，写清触发条件、现象、位置和影响。没有复现的风险单独标注。仅要求评审时不修改文件，已要求修复时在授权范围内修复并复测。
