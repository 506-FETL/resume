let pending:
  | Promise<typeof import('../adapters/automerge/document/manager')>
  | undefined

// WebKit 并发导入时可能先拿到尚未初始化 WASM 的命名空间。点击和真正打开要等同一次导入。
export function loadDocumentManager() {
  return (pending ??= import('../adapters/automerge/document/manager').catch(
    (error: unknown) => {
      pending = undefined

      throw error
    },
  ))
}
