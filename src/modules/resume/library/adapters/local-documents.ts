import { loadComponent } from '@/lib/loading/load-component'
import { getOfflineResumeById as readOne } from '@/modules/resume/adapters/indexeddb/queries'
import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'

export const getOfflineResumeById = readOne.bind(null, resolveTemplateBinding)

// 两个操作共用分包和重试结果，避免另一个入口再次命中浏览器缓存的失败地址。
export const loadBackupFiles = loadComponent(
  async () => {
    const { backupFiles } =
      await import('@/modules/resume/adapters/indexeddb/backup')

    return { backupFiles }
  },
  'backupFiles',
  'backup',
)

export async function downloadBackup(id: string) {
  const { default: files } = await loadBackupFiles()

  files.downloadBackupFile(await getOfflineResumeById(id))
}
