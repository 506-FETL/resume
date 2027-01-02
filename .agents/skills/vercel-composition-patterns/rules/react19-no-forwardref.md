# React 19 的 ref 与 Context

普通函数组件可以直接声明 `ref` 属性，转交给真实输入节点。对照已有调用处，确保键盘操作和弹层回焦仍然落在同一节点。

```tsx
function ComposerInput({ ref, ...props }: React.ComponentPropsWithRef<'input'>) {
  return <input ref={ref} {...props} />
}
```

组件或 Hook 内部需要按条件读取 Context 时，可用 `use(Context)`。无条件读取可沿用 `useContext(Context)`。不要为迁移语法批量改动现有 `forwardRef` 组件或第三方封装。
