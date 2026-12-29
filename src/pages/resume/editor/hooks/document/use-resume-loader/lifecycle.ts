import { backgroundFailure } from '@/lib/diagnostics'
import { flushRichTextMirror } from '@/modules/resume/application/document/rich-text-session'
import type { SupabaseUser } from '@/modules/identity/store'
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useCollaborationStore } from '@/modules/collaboration/store/session'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { subscribeToResumeConfigUpdates } from '@/modules/resume/adapters/supabase/library-events'
import useResumeConfigStore from '@/modules/resume/store/config'
import useResumeStore from '@/modules/resume/store/form'
import { getErrorMessage } from '@/utils/error'

export function useResumeLoaderCleanup() {
  // 先发起服务端 leave/revoke，再销毁本地文档，避免卸载时留下幽灵成员。
  useEffect(() => {
    const flushEdits = () => {
      flushRichTextMirror()

      const state = useResumeStore.getState()

      if (state.pendingChanges && !state.isSyncing) state.manualSync()
    }

    const saveOnHide = () => {
      if (document.visibilityState === 'hidden') flushEdits()
    }

    const protectEdits = (event: BeforeUnloadEvent) => {
      flushRichTextMirror()

      if (!useResumeStore.getState().pendingChanges) return

      event.preventDefault()
      event.returnValue = ''
      flushEdits()
    }

    document.addEventListener('visibilitychange', saveOnHide)
    window.addEventListener('beforeunload', protectEdits)

    return () => {
      document.removeEventListener('visibilitychange', saveOnHide)
      window.removeEventListener('beforeunload', protectEdits)
      useResumeConfigStore.getState().discardSpacingPreview()

      useCollaborationStore
        .getState()
        .stopSharing({
          silent: true,
          bestEffort: true,
        })
        .catch(backgroundFailure.cleanup)

      useResumeStore.getState().cleanup()
    }
  }, [])
}

export function useResumeDeletion(
  activeResumeId: string | undefined,
  currentUser: SupabaseUser,
) {
  const navigate = useNavigate()

  // 监听简历删除
  useEffect(() => {
    if (!activeResumeId || isOfflineResumeId(activeResumeId) || !currentUser)
      return

    let unSubscribe: (() => void) | undefined
    let cancelled = false

    subscribeToResumeUpdates()

    async function subscribeToResumeUpdates() {
      try {
        unSubscribe = await subscribeToResumeConfigUpdates((payload) => {
          if (cancelled) return
          if (payload.eventType !== 'DELETE') return

          const deletedResumeId = payload.old.resume_id

          if (deletedResumeId !== activeResumeId) return

          const resumeName = payload.old.display_name || '简历'

          toast.error(`简历 "${resumeName}" 已在其他窗口被删除`, {
            duration: 5000,
          })

          navigate('/resume')
        })

        if (cancelled) unSubscribe()
      } catch (error: unknown) {
        if (cancelled) return

        toast.error(`监听简历更新失败, ${getErrorMessage(error, '未知错误')}`)
      }
    }

    return () => {
      cancelled = true
      unSubscribe?.()
    }
  }, [activeResumeId, currentUser, navigate])
}
