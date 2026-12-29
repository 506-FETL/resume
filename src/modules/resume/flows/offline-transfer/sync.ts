import { isDeletingResume } from '@/store/resume-library/actions/delete-resumes'
import useCurrentResumeStore from '@/store/resume/current'
import { hasOfflineActivity } from '@/store/resume/offline-activity'
import { toast } from 'sonner'
import { getOfflineResumeById } from '@/modules/library/adapters/local-documents'
import { loadComponent } from '@/lib/loading/load-component'
import library from '@/store/resume-library'
import type { ResumeItem } from '@/store/resume-library/items/item'

const loadMigration = loadComponent(
  async () => {
    const { syncOfflineResumesToCloud } =
      await import('@/modules/resume/adapters/migration')

    return { syncOfflineResumesToCloud }
  },
  'syncOfflineResumesToCloud',
  'migration',
)

const loadPreparation = loadComponent(
  async () => {
    const { prepareTransferTarget } =
      await import('@/modules/optimization/adapters/transfer-service')

    return { prepareTransferTarget }
  },
  'prepareTransferTarget',
  'transfer',
)

const state = library.getState

// 共享选择和本页选择可能来自不同窗口，各自只跟随已被清理的来源。
function followSyncedResume(id: string, targetId: string) {
  try {
    const { storage, name, version } =
      useCurrentResumeStore.persist.getOptions()

    if (!storage || !name) return

    const saved = storage.getItem(name)

    if (!saved || !('state' in saved)) return
    if (typeof saved.version === 'number' && saved.version !== version) return

    if (saved.state?.resumeId === id)
      storage.setItem(name, {
        ...saved,
        state: { ...saved.state, resumeId: targetId },
      })

    if (useCurrentResumeStore.getState().resumeId === id)
      useCurrentResumeStore.persist.rehydrate()
  } catch {
    // 本地存储不可用不能改变已经确认的迁移回执。
  }
}

export async function syncResumes(selectedIds: string[]) {
  const { libraryAccountId, libraryGeneration, isSyncing } = state()

  if (isSyncing || !libraryAccountId || !selectedIds.length) return

  const current = () =>
    state().libraryGeneration === libraryGeneration &&
    state().libraryAccountId === libraryAccountId

  const ids = new Set(selectedIds)

  const deleting = (id: string) =>
    state()._localDeletingIds.has(id) || isDeletingResume(id, libraryAccountId)

  const allowed = new Set([...ids].filter((id) => !deleting(id)))

  library.setState({ isSyncing: true, syncingIds: allowed })

  // 迁移另行读取会话。切号又切回时，仅比较账号无法识别旧任务。
  function assertCurrent(owner = libraryAccountId) {
    if (!current() || owner !== libraryAccountId)
      throw new Error('同步账号已变更')
  }

  try {
    const [{ default: migrate }, { default: prepare }] = await Promise.all([
      loadMigration(),
      loadPreparation(),
    ])

    if (!current()) return

    const items = await migrate(
      (id) => {
        assertCurrent()

        if (!allowed.has(id)) throw new Error('本地简历正在删除，请稍后重试')

        return getOfflineResumeById(id)
      },
      async (resume, owner) => {
        assertCurrent(owner)

        const check = () => {
          assertCurrent()

          if (deleting(resume.resume_id))
            throw new Error('本地简历正在删除，请稍后重试')
          if (hasOfflineActivity(resume.resume_id))
            throw new Error('简历仍在编辑或保存，请稍后重试')
        }

        check()

        const target = await prepare(resume, owner, check)

        check()

        const { syncingIds } = state()

        if (deleting(target.targetId))
          throw new Error('云端简历正在删除，请核对后重试')

        // 回声可能先于上传回执到达，原稿和云端目标都要保护到列表刷新结束。
        library.setState({
          syncingIds: new Set([...syncingIds, target.targetId]),
        })

        return target
      },
      [...ids],
      (id, targetId) => {
        if (!current()) return

        // 关窗后仍能操作列表。已清理的原稿立即退场，整批结束再统一取数。
        if (!hasOfflineActivity(id)) followSyncedResume(id, targetId)

        const { libraryItems, libraryOptions, libraryPendingItems } = state()

        const affected = (row: ResumeItem) =>
          row.resume_id === id || row.parent_resume_id === id

        if (
          libraryItems.some(affected) ||
          libraryPendingItems.some(affected) ||
          libraryOptions.some(affected)
        )
          state().removeSyncedResumes([id])
      },
    )

    if (!current()) return

    // 同名稿可能有不同结果。列表和批次提示共用文案，不能直接展示底层错误。
    const failedMessage = '简历未能上传'
    const issues = new Map<string, string>()
    const warnings = new Map<string, number>()
    const successIds: string[] = []
    const missingIds: string[] = []
    let refreshCloud = false
    let failed = 0

    for (const item of items) {
      let message: string

      switch (item.status) {
        case 'synced':
          successIds.push(item.id)
          refreshCloud = true
          continue
        case 'missing':
          missingIds.push(item.id)
          continue
        case 'failed':
          failed++
          issues.set(item.id, failedMessage)
          continue
        case 'cleanup-pending':
          refreshCloud = true
          message = '已上传，请核对本地副本和检查记录后重试'
          break
        case 'conflict':
          refreshCloud = true
          message =
            item.reason === 'missing'
              ? '未找到云端简历，已保留本地简历，请核对'
              : '本地与云端内容不同，请核对两份简历'

          break
        case 'unconfirmed':
          message = '上传结果待核实，请重试同步'
          break
        case 'deferred':
          message = '简历仍在生成，请完成后再同步'
          break
      }

      issues.set(item.id, message)
      warnings.set(message, (warnings.get(message) ?? 0) + 1)
    }

    // 批次期间翻页或重开弹窗，旧缓存可能再次展示已清理项。
    if (successIds.length || missingIds.length)
      state().removeSyncedResumes(successIds, missingIds)

    if (successIds.length)
      toast.success(`已同步 ${successIds.length} 个简历到云端`)

    for (const [message, count] of warnings)
      toast.warning(`${count} 份${message}`)

    if (failed) toast.error(`${failed} 份${failedMessage}`)

    const missing = missingIds.length > 0

    if (!refreshCloud && !missing) return issues

    try {
      const { libraryActive } = state()

      await state().invalidateLibrary()

      if (!current()) return
      if (libraryActive) return issues

      if (missing && state().showSyncDialog)
        await state().loadLibraryOfflineOptions()
      if (refreshCloud && current())
        await state().refreshUnpagedCloudResumes(current)
    } catch {
      if (current()) toast.error('云端列表刷新失败，请刷新页面查看已同步简历')
    }

    if (current()) return issues
  } catch {
    if (current()) toast.error('同步失败，请稍后重试')
  } finally {
    if (current()) library.setState({ isSyncing: false, syncingIds: new Set() })
  }
}
