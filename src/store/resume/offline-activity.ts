// 简历库不能为了检查待保存的稿件而加载编辑器。保存队列由表单首次加载时创建。
let active: ((id: string) => boolean) | undefined

export function registerOfflineActivity(read: (id: string) => boolean) {
  active = read
}

export function hasOfflineActivity(id: string) {
  return active?.(id) ?? false
}
