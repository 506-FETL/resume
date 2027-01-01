import { loadComponent } from '@/lib/loading/load-component'
import { getOfflineResumeById as readOne } from '@/modules/resume/adapters/indexeddb/queries'
import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'

export const getOfflineResumeById = readOne.bind(null, resolveTemplateBinding)

export const loadBackupFiles = loadComponent(
  () => import('@/modules/resume/adapters/indexeddb/backup'),
  'backupFiles',
)

export async function downloadBackup(id: string) {
  const { default: files } = await loadBackupFiles()

  files.downloadBackupFile(await getOfflineResumeById(id))
}
