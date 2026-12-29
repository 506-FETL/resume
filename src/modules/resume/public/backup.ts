import type { OfflineResumeRecord } from '../contracts/offline-record'
import { readStoredResume } from '../adapters/indexeddb/read-model'
import {
  importOfflineResume,
  serializeBackup,
} from '../adapters/indexeddb/storage/backup'

function downloadBackupFile(source: OfflineResumeRecord | undefined) {
  if (!source) throw new Error('找不到这份本地简历')

  const content = serializeBackup(source)
  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = 'GResume-' + new Date().toISOString().slice(0, 10) + '.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}

async function restoreBackup(
  file: File,
  signal: AbortSignal,
  onCommitted?: () => void,
) {
  if (file.size > 10 * 1024 * 1024) throw new Error('备份文件不能超过 10 MB')

  const id = await importOfflineResume(await file.text(), signal)

  // 写入已提交。即使接下来的读回失败，调用方也要知道库中已新增副本。
  onCommitted?.()

  const item = await readStoredResume(id)

  if (!item) throw new Error('无法读回还原的简历，请检查简历库。')

  return item
}

export const backupFiles = { downloadBackupFile, restoreBackup }
