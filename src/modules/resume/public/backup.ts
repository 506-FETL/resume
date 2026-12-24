import type { ReadOfflineResume } from '../adapters/indexeddb/queries'
import {
  exportOfflineResume,
  importOfflineResume,
} from '../adapters/indexeddb/storage/backup'

export async function downloadBackup(read: ReadOfflineResume, id: string) {
  const content = await exportOfflineResume(read, id)
  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = 'GResume-' + new Date().toISOString().slice(0, 10) + '.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export async function restoreBackup(
  read: ReadOfflineResume,
  file: File,
  signal: AbortSignal,
) {
  if (file.size > 10 * 1024 * 1024) throw new Error('备份文件不能超过 10 MB')

  const id = await importOfflineResume(await file.text(), signal)
  const item = await read(id)

  if (!item) throw new Error('无法读回还原的简历，请检查简历库。')

  return item
}
