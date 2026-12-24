import { getDB } from './storage/database'

// 投影只拿只读事务，游标和计数使用同一个快照。
export async function openResumeRead() {
  return (await getDB()).transaction('resumes', 'readonly')
}

export async function countOfflineResumes() {
  return (await getDB()).count('resumes')
}

export async function readStoredResume(id: string, signal?: AbortSignal) {
  const db = await getDB()

  signal?.throwIfAborted()

  return db.get('resumes', id)
}

// 回访时仍向 IndexedDB 核对，其他窗口可能已创建第一份简历。
export async function isOfflineResumeStoreEmpty() {
  try {
    return (await countOfflineResumes()) === 0
  } catch {
    // 不能确认空库时仍走完整读取，由原有错误提示提供重试。
    return false
  }
}
