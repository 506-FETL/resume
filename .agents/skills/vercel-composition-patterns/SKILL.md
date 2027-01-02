---
name: vercel-composition-patterns
description: 当 React 组件的模式开关互相冲突、共享状态层层传递，或需要为多个实际入口设计组合 API 时使用。
license: MIT
metadata:
  upstream: vercel-labs/agent-skills
  source: https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/composition-patterns
---

# 组件组合与状态归属

先并排看真实调用点，列出各自显示什么、谁可以操作、谁持有草稿、关闭后哪些状态保留。一个局部条件用现有属性即可。

- **互斥模式。** 多个布尔值允许无效组合时，比较[减少模式开关](rules/architecture-avoid-boolean-props.md)和[显式变体](rules/patterns-explicit-variants.md)。例如只读预览与可编辑面板共享布局，保存动作只放在可编辑入口。
- **结构不同。** 优先让调用方用 [children](rules/patterns-children-over-render-props.md) 组合稳定内容。多个部件共享同一交互时才考虑[组合组件](rules/architecture-compound-components.md)。需要把动态数据交还给调用方时保留 render prop。
- **状态共享。** 按[最近的共同拥有者](rules/state-lift-state.md)确定生命周期。子树可用 Context。确有多种实现时查[状态与视图分离](rules/state-decouple-implementation.md)和[上下文接口](rules/state-context-interface.md)。不要为组合组件复制 Zustand 或 React Query 已管理的状态。
- **React 19。** 新 API 的 ref 和 Context 写法查[示例](rules/react19-no-forwardref.md)。已有组件沿用兼容写法，保留 Radix 的 ref、事件合并与焦点管理。

先复用[已有组件](../../../src/components/ui/)。在每个受影响入口验证键盘、禁用、取消、保存失败、关闭重开和输入保留。确认减少了调用方需要了解的细节。
