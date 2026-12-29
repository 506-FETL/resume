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
import {
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
  subscribeTrackerAccountScope,
} from '@/modules/tracker/store/account-scope'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

// 岗位鉴权会卸载页面。只记住原导航，不跨账户保留岗位或职位原文。
const visitedActions = new WeakSet<ReturnType<typeof useLocation>>()

function bindingQueue() {
  return {
    pending: Promise.resolve(),
    lastBinding: null as JobContext | null,
    suppressAction: false,
    operation: 0,
  }
}

export function useJobPreparation(loading: boolean) {
  const scope = useSyncExternalStore(
    subscribeTrackerAccountScope,
    getTrackerAccountScope,
    getTrackerAccountScope,
  )

  const openDeriveFor = useResumeListStore((state) => state.openDeriveFor)

  const customize = useCallback(
    (resumeId: string) => {
      if (scope !== getTrackerAccountScope()) return

      prepareVariantInput(resumeId)
      openDeriveFor(resumeId)
    },
    [scope, openDeriveFor],
  )

  const [routeParams] = useSearchParams()
  const location = useLocation()
  const active = isResumeLibrary(location.pathname)
  const routeJobId = active ? routeParams.get('jobId') : null
  const routeAction = routeParams.get('action')

  const jobContext = useJobContextStore(({ context }) =>
    context?.id === routeJobId && context.userId === scope.userId
      ? context
      : null,
  )

  const [selection, setSelection] = useState<{
    resumeId: string
    editing: boolean
  } | null>(null)

  const queueRef = useRef<ReturnType<typeof bindingQueue> | null>(null)

  const jobActionRef = useRef<{
    intent: string
    initial: JobContext
    generation: number | null
    handled: string | null
  } | null>(null)

  useEffect(() => {
    if (!jobContext || !isTrackerAccountScopeCurrent(scope)) return

    const intent = `${location.key}:${jobContext.id}:${routeAction}`

    if (jobActionRef.current?.intent !== intent) {
      jobActionRef.current = {
        intent,
        initial: jobContext,
        generation: visitedActions.has(location) ? null : scope.generation,
        handled: null,
      }

      visitedActions.add(location)
    }

    const action = jobActionRef.current
    const { resumeId } = jobContext
    const queue = queueRef.current

    if (loading || selection || !resumeId) return

    // 只接受进入页面时看到的原稿或本次选稿回执，外部改绑和切回账户都不补开弹窗。
    if (
      queue?.lastBinding !== jobContext &&
      (action.initial !== jobContext || action.generation !== scope.generation)
    )
      return
    if (queue?.lastBinding === jobContext && queue.suppressAction) {
      queue.suppressAction = false
      action.handled = resumeId

      return
    }
    if (action.handled === resumeId) return

    action.handled = resumeId

    if (routeAction === 'customize') {
      if (!jobContext.jdText?.trim()) toast.info('请先返回岗位补充 JD 原文')
      else customize(resumeId)
    }
    if (routeAction === 'share')
      useQuickShare.getState().openDialog(resumeId, jobContext.resumeName)
  }, [location, jobContext, routeAction, loading, selection, customize, scope])

  useLayoutEffect(() => {
    setSelection(null)

    return () => {
      queueRef.current = null
    }
  }, [routeJobId, scope])

  // “设为准备简历”和“继续编辑”共用同一队列。已发出的请求可能先改掉岗位的原绑定。
  async function prepareForJob(
    resumeId: string,
    openEditor?: (jobId: string) => void,
  ) {
    if (!jobContext || !isTrackerAccountScopeCurrent(scope)) {
      toast.error('请等岗位加载完成后再试。')

      return
    }

    const queue = (queueRef.current ??= bindingQueue())
    const operation = ++queue.operation

    const active = () =>
      queueRef.current === queue && isTrackerAccountScopeCurrent(scope)

    const latest = () => active() && queue.operation === operation

    setSelection({ resumeId, editing: !!openEditor })

    // 已发出的绑定要等真实回执，未开始的选择只执行最后一次。
    queue.pending = queue.pending.then(async () => {
      if (!latest()) return

      const original = useJobContextStore.getState().context

      try {
        // 只承接本队列的上一次写入，不借用外部刷新后的绑定。
        if (
          !original ||
          (original !== jobContext && original !== queue.lastBinding)
        )
          throw new Error('岗位已更新，请核对后重新选择。')

        const sameJob = () =>
          active() && useJobContextStore.getState().context === original

        const context = await bindJobResume(
          jobContext.id,
          resumeId,
          sameJob,
          original.resumeId,
        )

        if (!sameJob()) return

        queue.suppressAction = !latest() || !!openEditor
        queue.lastBinding = context
        useJobContextStore.getState().setContext(context)

        if (!latest()) return
        if (openEditor) openEditor(context.id)
        else toast.success('已设为准备中的简历')
      } catch (error) {
        if (!latest() || useJobContextStore.getState().context !== original)
          return

        toast.error(error instanceof Error ? error.message : '关联失败，请重试')
      } finally {
        if (latest()) setSelection(null)
      }
    })

    return queue.pending
  }

  const preparingResume =
    selection && !selection.editing ? selection.resumeId : null

  function edit(resume: ResumeItem, openEditor: (jobId?: string) => void) {
    if (!active) return
    if (
      resume.isOffline &&
      useResumeListStore.getState().syncingIds.has(resume.resume_id)
    ) {
      toast.info('这份简历正在同步，请稍后再编辑')

      return
    }

    if (resume.derived_status === 'generating' && !resume.isOffline) {
      toast.info('岗位副本正在生成，请完成后再打开')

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
