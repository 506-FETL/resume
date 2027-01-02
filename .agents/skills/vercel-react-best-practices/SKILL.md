---
name: vercel-react-best-practices
description: 处理 React 19 与 Vite 的请求串行、首屏分包、重复渲染、逐键输入延迟和长列表性能。组件 API 设计单独看组合模式。
license: MIT
metadata:
  upstream: vercel-labs/agent-skills
  source: https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/react-best-practices
---

# React 性能排查

先按[性能排查约定](../../../AGENTS.md#性能排查)量出用户在等哪一步。用同一生产构建方式和样本，对齐网络瀑布、Vite 模块图、React 提交记录与首次可操作时间。按症状只看相关规则。

## 等待请求或分包

- 先[排除无效请求](rules/async-cheap-condition-before-await.md)，再[延后分支中的等待](rules/async-defer-await.md)、[并行独立请求](rules/async-parallel.md)。核对身份、目标和权限依赖。列表与统计可独立失败时，分别展示和重试。沿用 React Query 的账户隔离与请求复用。
- 首屏引入编辑器或排版引擎时，查[聚合导出](rules/bundle-barrel-imports.md)、[动态路径](rules/bundle-analyzable-paths.md)和[条件加载](rules/bundle-conditional.md)。确认 Vite 产物的实际依赖边。只有用户意图明确且首次操作确有等待，才考虑[预加载](rules/bundle-preload.md)。
- 示例中的其他框架配置不适用于这里。保留样式与副作用顺序，复测首开、首次点击和分包失败。

## 输入、流式输出或列表变慢

- 从一次输入观察哪些组件提交。查[订阅范围](rules/rerender-split-combined-hooks.md)、[延迟读取](rules/rerender-defer-reads.md)、[派生值](rules/rerender-derived-state-no-effect.md)、[依赖项](rules/rerender-dependencies.md)和[事件中的逻辑](rules/rerender-move-effect-to-event.md)。Zustand 只订阅所需字段。
- 输入保持同步，耗时的次要展示按需[延后更新](rules/rerender-use-deferred-value.md)。[瞬时值](rules/rerender-use-ref-transient-values.md)可用 ref 保存，不能丢失需要显示、保存或结算的内容。
- 组件重挂载导致丢焦点时查[内联组件](rules/rerender-no-inline-components.md)。稳定内容可[移出渲染路径](rules/rendering-hoist-jsx.md)。考虑[缓存渲染](rules/rerender-memo.md)前先核对属性是否稳定和实际收益。
- 大列表先检查分页、可见卡片数和[重复遍历](rules/js-index-maps.md)。[跳过屏外绘制](rules/rendering-content-visibility.md)需另外核对测量、滚动定位和无障碍行为，避免影响简历分页与打印。频繁修改样式时查[批量写入](rules/js-batch-dom-css.md)。

复测时保留原数据量、视口和操作顺序。报告首屏与后续操作各自的变化，检查焦点、回页、切换账户和局部失败。
