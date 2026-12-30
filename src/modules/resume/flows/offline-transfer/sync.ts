import useCurrentResumeStore from '@/modules/resume/store/current'
import { hasOfflineActivity } from '@/modules/resume/store/offline-activity'
import { toast } from 'sonner'
import { getOfflineResumeById } from '@/modules/resume/library/adapters/local-documents'
import library from '@/modules/resume/library/store'

const state = library.getState

export async function syncResumes(selectedIds: string[]) {
  const { libraryAccountId, isSyncing } = state()

  if (isSyncing || !libraryAccountId || !selectedIds.length) return

  const current = () => state().libraryAccountId === libraryAccountId

  const ids = new Set(selectedIds)

  const deleting = (id: string) => state()._localDeletingIds.has(id)

  const allowed = new Set([...ids].filter((id) => !deleting(id)))

  library.setState({ isSyncing: true, syncingIds: allowed })

  try {
    const [
      { syncOfflineResumesToCloud: migrate },
      { prepareTransferTarget: prepare },
    ] = await Promise.all([
      import('@/modules/resume/adapters/migration'),
      import('@/modules/optimization/adapters/transfer-service'),
    ])

    if (!current()) return

    const items = await migrate(
      (id) => {
        if (!allowed.has(id)) throw new Error('本地简历正在删除，请稍后重试')

        return getOfflineResumeById(id)
      },
      async (resume, owner) => {
        const check = () => {
          if (!current() || owner !== libraryAccountId)
            throw new Error('同步账号已变更')
          if (hasOfflineActivity(resume.resume_id))
            throw new Error('简历仍在编辑或保存，请稍后重试')
        }

        check()

        const target = await prepare(resume, owner)

        check()

        const { syncingIds } = state()

        if (deleting(target.targetId))
          throw new Error('云端简历正在删除，请核对后重试')

        // 回声可能先于上传回执到达，原稿和云端目标都要保护到列表刷新结束。
        library.setState({
          syncingIds: new Set([...syncingIds, target.targetId]),
        })

        return { ...target, assertCurrent: check }
      },
      [...ids],
      (id, targetId) => {
        if (!current()) return

        const selected = useCurrentResumeStore.getState()

        if (selected.resumeId === id)
          selected.setCurrentResume(targetId, selected.resumeType ?? 'default')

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
      await state().invalidateLibrary()

      if (!current()) return
    } catch {
      if (current()) toast.error('云端列表刷新失败，请刷新页面查看已同步简历')
    }

    if (current()) return issues
  } catch {
    if (current()) toast.error('同步失败，请刷新页面后重试')
  } finally {
    if (current()) library.setState({ isSyncing: false, syncingIds: new Set() })
  }
}
