export const draftKey = (owner: string, id: string | null) =>
  'assistant-draft-v1:' + owner + ':' + (id ?? 'new')

export function clearAssistantDrafts(owner: string) {
  try {
    const prefix = 'assistant-draft-v1:' + owner + ':'

    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(prefix)) sessionStorage.removeItem(key)
  } catch {
    // 浏览器可能禁用存储。
  }
}
