import { bindJobResume } from '@/flows/tracker/job-context'
import { useJobContextStore } from '@/store/tracker/job-context'
import useResumeListStore from '@/store/resume-library'
import useShareStore from '@/flows/share/store'
import {
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/store/tracker/account-scope'
import useUserStore from '@/store/user'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

export function useJobPreparation(loading: boolean) {
  const user = useUserStore((state) => state.currentUser)
  const openDeriveFor = useResumeListStore((state) => state.openDeriveFor)
  const jobContext = useJobContextStore((state) => state.context)
  const [routeParams] = useSearchParams()
  const routeJobId = routeParams.get('jobId')
  const routeAction = routeParams.get('action')

  const [preparingResume, setPreparingResume] = useState<{
    jobId: string
    userId: string | null
    resumeId: string
  } | null>(null)

  const visitRef = useRef(0)
  const prepareOperationRef = useRef(0)
  const prepareQueueRef = useRef<Promise<void>>(Promise.resolve())
  const lastBindingRef = useRef<typeof jobContext>(null)
  const handledJobActionRef = useRef<string | null>(null)

  useEffect(() => {
    if (
      !jobContext ||
      jobContext.id !== routeJobId ||
      !jobContext.resumeId ||
      loading
    )
      return

    const key = `${user?.id}:${jobContext.id}:${jobContext.resumeId}:${routeAction}`

    if (handledJobActionRef.current === key) return

    handledJobActionRef.current = key

    if (routeAction === 'customize') {
      if (!jobContext.jdText?.trim()) toast.info('请先返回岗位补充 JD 原文')
      else openDeriveFor(jobContext.resumeId)
    }
    if (routeAction === 'share')
      useShareStore
        .getState()
        .openDialog(jobContext.resumeId, jobContext.resumeName)
  }, [jobContext, routeJobId, routeAction, loading, openDeriveFor, user?.id])

  useLayoutEffect(() => {
    setPreparingResume(null)
    lastBindingRef.current = null

    return () => {
      visitRef.current += 1
      prepareOperationRef.current += 1
    }
  }, [routeJobId, user?.id])

  async function prepareForJob(resumeId: string) {
    if (!jobContext || jobContext.id !== routeJobId) return

    const jobId = jobContext.id
    const scope = getTrackerAccountScope()
    const visit = visitRef.current
    const operation = ++prepareOperationRef.current

    setPreparingResume({ jobId, userId: scope.userId, resumeId })

    const isCurrent = () =>
      operation === prepareOperationRef.current &&
      isTrackerAccountScopeCurrent(scope) &&
      useJobContextStore.getState().context?.id === jobId &&
      useJobContextStore.getState().context?.userId === scope.userId

    // 顺序写入，防止较早的绑定请求最后落库，覆盖用户的最新选择。
    prepareQueueRef.current = prepareQueueRef.current.then(async () => {
      if (!isCurrent()) return

      try {
        const original = useJobContextStore.getState().context

        // 连续切换可以承接队列里自己的落库回执，不能借用外部刷新产生的新绑定。
        if (
          !original ||
          (original !== jobContext && original !== lastBindingRef.current)
        )
          throw new Error('岗位已更新，请核对后重新选择。')

        const sameJob = () =>
          visitRef.current === visit &&
          isTrackerAccountScopeCurrent(scope) &&
          useJobContextStore.getState().context === original

        const context = await bindJobResume(
          jobId,
          resumeId,
          sameJob,
          original.resumeId,
        )

        if (!sameJob()) return

        lastBindingRef.current = context
        useJobContextStore.getState().setContext(context)

        if (isCurrent()) toast.success('已设为准备中的简历')
      } catch (error) {
        if (!isCurrent()) return

        toast.error(error instanceof Error ? error.message : '关联失败，请重试')
      } finally {
        if (isCurrent()) setPreparingResume(null)
      }
    })

    return prepareQueueRef.current
  }

  return { jobContext, routeJobId, preparingResume, prepareForJob }
}
