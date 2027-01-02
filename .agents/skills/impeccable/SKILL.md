---
name: impeccable
description: 评审或精修 GResume 已有页面的视觉层级、文案、组件一致性和操作体验。critique 只读评审，polish 在授权范围内修改。
metadata:
  version: 4.8.0
  upstream: pbakaus/impeccable
  reviewed-upstream: "4.13.24 (critique, polish)"
  source: https://github.com/pbakaus/impeccable/tree/a4c486206b5f17c7aab885bc314046352c62877a/.agents/skills/impeccable/reference
---

# GResume 界面评审与精修

先确认用户要完成的操作、目标页面和验收条件。以 [产品定位](../../../PRODUCT.md)、[设计规范](../../../DESIGN.md)、[仓库约定](../../../AGENTS.md) 和邻近的已实现组件为依据。简历纸张的模板、字体与分页独立于应用界面。

- [critique](reference/critique.md) 用于评估现有界面，按任务影响报告问题。评审不授权改代码。
- [polish](reference/polish.md) 用于改善已经明确的界面问题。局部改动沿用原来的视觉方向、交互和无障碍行为。
- 涉及交互动效时查 [项目动效规则](../../../AGENTS.md#动效与弹层)。在实际页面复核相关的桌面和手机路径，说明哪些结论仅来自静态检查。

日常评审与精修无需先做概念图、重新初始化设计系统、启动自动扫描或写入评审快照。用户明确要求其他 Impeccable 专项命令时，按需查 [命令索引](reference/routing.md) 和对应参考文件。命令示例沿用项目的授权、浏览器和交付约定，不自动启用钩子、生成额外资产、发起外部请求或发布。
