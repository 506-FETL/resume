---
name: emil-design-eng
description: 设计按钮按压、菜单、浮层、抽屉、拖动或状态切换的交互反馈，确定是否需要动效、起点、缓动与中断方式。既有动效验收和掉帧排查各用对应专项。
license: MIT
metadata:
  upstream: emilkowalski/skills
  source: https://github.com/emilkowalski/skills/tree/f5ea3bc7340940483154e298c5c30905bad43b94/skills/emil-design-eng
---

# 决定交互如何响应

从用户刚做的动作和下一步要看的位置开始。先看[设计规范](../../../DESIGN.md)与[公共预设](../../../src/lib/motion.ts)，保持原有组件、反馈时机和读屏语义。

## 什么应该动

- 输入、选区和快捷操作要立刻响应。保持阅读对象和命中区域稳定。已有状态色、焦点或文字能说明结果时，无需额外弹跳、错峰或移动正文。
- 需要说明来源和去向时，菜单从触发处展开，抽屉沿进入方向返回。拖动跟随手指，松开时根据当前位置和速度选择落点。状态过渡可以打断，业务提交权限独立判断。
- 先定层级再调细节。按钮按下时检查图标与文字是否一起反馈。阴影表现表面高度，和邻近浮层一致。不要用阴影替代焦点环或用动画延后错误提示。

## 选择时间和手感

| 情景 | 起点 |
| --- | --- |
| 即时按压、悬停 | 现有样式与 `DURATION.fast`。悬停增强只对支持悬停的指针生效 |
| 菜单与弹窗 | `TRANSITION.enter` 进入减速，`TRANSITION.exit` 快速离开。跟随 Radix 的实际位置、开关与退出生命周期 |
| 紧凑内容切换 | 需要先退后进时查 `CONTENT_SWITCH`。避免上一项退出期间阻塞新输入 |
| 布局排序和手势 | 比较 `SPRING.layout` 与已有实现。用真实距离和速度检查能否被接住、反向、取消 |

桌面和手机遵循同一反馈逻辑。接入 [useReducedMotion](../../../src/hooks/rendering/use-reduced-motion.ts)，切换偏好时直接呈现可操作终态。需要细节时选读[交互方案](references/recipes.md)或[变换与弹簧](references/techniques.md)。已有组件实现示例查 [transitions-dev](../transitions-dev/SKILL.md)，验收查[动效审查](../review-animations/SKILL.md)。
