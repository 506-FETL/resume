import { getOfflineResumeById } from '@/composition/library/local-documents'
import { prepareTransferTarget } from '@/composition/optimization/transfer'
import { toast } from 'sonner'
import { hasOfflineResumes } from '@/composition/resume/offline/local-documents'
import { syncOfflineResumesToCloud } from '@/composition/resume/offline/migration'

export async function hasOfflineResumesToSync() {
  try {
    return await hasOfflineResumes()
  } catch {
    toast.error('检查本地简历失败，请稍后重试')

    return false
  }
}

export async function autoSyncOnLogin() {
  try {
    const hasOfflineResumes = await hasOfflineResumesToSync()

    if (!hasOfflineResumes) return

    // 显示同步提示
    const syncPromise = syncOfflineResumesToCloud(
      getOfflineResumeById,
      prepareTransferTarget,
    )

    toast.promise(syncPromise, {
      loading: '正在同步本地简历到云端...',
      success: (result) => {
        if (result.failed > 0) {
          return `同步完成：成功 ${result.success} 个，失败 ${result.failed} 个`
        }

        return `成功同步 ${result.success} 个本地简历到云端`
      },
      error: '同步失败，请稍后重试',
    })

    const result = await syncPromise

    // 如果有失败的，显示详细错误
    if (result.failed > 0 && result.errors.length > 0) {
      console.error('同步失败的简历:', result.errors)
      toast.error(`部分简历同步失败，详情请查看控制台`)
    }
  } catch (error) {
    console.error('自动同步失败:', error)
    toast.error('同步本地简历失败，请稍后重试')
  }
}
