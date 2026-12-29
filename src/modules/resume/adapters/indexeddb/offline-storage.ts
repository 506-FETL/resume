import { readStoredResume } from './read-model'

export { readStoredResume }

export { countOfflineResumes, isOfflineResumeStoreEmpty } from './read-model'

// 首屏只检查本地是否有记录，准备预览时才加载旧稿外观规则。
export async function readOfflinePreview(id: string, signal: AbortSignal) {
  const [record, { hydrateOfflineResumeData }] = await Promise.all([
    readStoredResume(id, signal),
    import('./appearance'),
  ])

  signal.throwIfAborted()

  if (!record) return

  return { ...hydrateOfflineResumeData(record.data), type: record.type }
}
