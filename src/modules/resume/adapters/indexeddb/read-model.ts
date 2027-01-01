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
