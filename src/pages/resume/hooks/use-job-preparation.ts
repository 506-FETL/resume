import { bindJobResume } from '@/modules/tracker/flows/job-context'
import {
  useJobContextStore,
  type JobContext,
} from '@/modules/tracker/store/job-context'
import useResumeListStore from '@/modules/resume/library/store'
import type { ResumeItem } from '@/modules/resume/library/store/items/item'
import { prepareVariantInput } from '@/modules/optimization/flows/components/jd-variant/hooks/use-generator'
import { isResumeLibrary } from '@/routes/policy'
import useQuickShare from '@/modules/share/store/quick-dialog'
import useUserStore from '@/modules/identity/store'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

export function useJobPreparation(loading: boolean) {
  const userId = useUserStore((state) => state.currentUser?.id)
  const openDeriveFor = useResumeListStore((state) => state.openDeriveFor)

  const customize = useCallback(
    (resumeId: string) => {
      prepareVariantInput(resumeId)
      openDeriveFor(resumeId)
    },
    [openDeriveFor],
  )

  const [routeParams, setRouteParams] = useSearchParams()
  const location = useLocation()
  const active = isResumeLibrary(location.pathname)
  const routeJobId = active ? routeParams.get('jobId') : null
  const routeAction = routeParams.get('action')

  const jobContext = useJobContextStore(({ context }) =>
    context?.id === routeJobId && context.userId === userId ? context : null,
  )

  const [preparingResume, setPreparingResume] = useState<string | null>(null)
  const activeJobRef = useRef<JobContext | null>(null)

  const intentRef = useRef<{
    key: string
    initial: JobContext
    handled: boolean
  } | null>(null)

  useEffect(() => {
    if (!jobContext || (routeAction !== 'share' && routeAction !== 'customize'))
      return

    const key = `${location.key}:${jobContext.id}:${routeAction}`

    if (intentRef.current?.key !== key)
      intentRef.current = {
        key,
        initial: jobContext,
        handled: false,
      }

    const action = intentRef.current
    const { resumeId } = jobContext

    if (
      loading ||
      preparingResume ||
      !resumeId ||
      action.handled ||
      action.initial !== jobContext
    )
      return

    action.handled = true

    const next = new URLSearchParams(routeParams)

    next.delete('action')
    setRouteParams(next, { replace: true })

    if (routeAction === 'share')
      useQuickShare.getState().openDialog(resumeId, jobContext.resumeName)
    else if (!jobContext.jdText?.trim()) toast.info('请先返回岗位补充 JD 原文')
    else customize(resumeId)
  }, [
    location.key,
    jobContext,
    routeAction,
    routeParams,
    setRouteParams,
    loading,
    preparingResume,
    customize,
  ])

  useLayoutEffect(() => {
    activeJobRef.current = jobContext
    setPreparingResume(null)

    return () => {
      activeJobRef.current = null
    }
  }, [jobContext])

  async function prepareForJob(
    resumeId: string,
    openEditor?: (jobId: string) => void,
  ) {
    if (preparingResume) return
    if (!jobContext) {
      toast.error('请等岗位加载完成后再试。')

      return
    }

    setPreparingResume(resumeId)

    try {
      const saved = await bindJobResume(
        jobContext.id,
        resumeId,
        jobContext.resumeId,
      )

      if (activeJobRef.current !== jobContext) return

      useJobContextStore.getState().setContext(saved)

      if (openEditor) openEditor(saved.id)
      else {
        if (intentRef.current) intentRef.current.initial = saved

        toast.success('已设为准备中的简历')
      }
    } catch (error) {
      if (
        activeJobRef.current === jobContext &&
        useJobContextStore.getState().context === jobContext
      )
        toast.error(error instanceof Error ? error.message : '关联失败，请重试')
    } finally {
      if (activeJobRef.current === jobContext) setPreparingResume(null)
    }
  }

  function edit(resume: ResumeItem, openEditor: (jobId?: string) => void) {
    if (!active) return
    if (
      resume.isOffline &&
      useResumeListStore.getState().syncingIds.has(resume.resume_id)
    ) {
      toast.info('这份简历正在同步，请稍后再编辑')

      return
    }

    if (!routeJobId) return openEditor()
    if (resume.isOffline) {
      toast.info('请先将这份简历同步到云端，再用于岗位准备')

      return
    }

    return prepareForJob(resume.resume_id, openEditor)
  }

  return {
    jobContext,
    routeJobId,
    preparingResume,
    prepareForJob,
    edit,
    customize,
  }
}
