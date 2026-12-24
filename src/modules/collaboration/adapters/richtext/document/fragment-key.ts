// 表单路径会随排序变化。已补齐身份的经历始终绑定同一段协作正文。
export function buildFragmentKey(
  sectionKey: string,
  relativePath: string,
  entryId?: string,
): string {
  if (entryId)
    return JSON.stringify([sectionKey, entryId, relativePath.split('.').at(-1)])

  return relativePath ? `${sectionKey}.${relativePath}` : sectionKey
}
