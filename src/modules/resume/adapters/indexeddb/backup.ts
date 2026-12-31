import type { OfflineResumeRecord } from '../../contracts/offline-record'
import { importOfflineResume, serializeBackup } from './storage/backup'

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

async function restoreBackup(file: File, signal: AbortSignal) {
  if (file.size > 10 * 1024 * 1024) throw new Error('备份文件不能超过 10 MB')

  return importOfflineResume(await file.text(), signal)
}

export const backupFiles = { downloadBackupFile, restoreBackup }
