import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { RouteSkeleton } from '@/app/route-skeleton'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { readJobContext } from '@/modules/tracker/flows/job-context'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import { isHistoryPage, prepareHistoryTarget } from '@/routes/resume/history'
import { isResumeLibrary } from '@/routes/policy'
import {
  isOptimizePage,
  prepareOptimizeReport,
} from '@/routes/optimization/prepare'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'

/** Load ownership before mounting editor/history/optimization consumers. */
export function JobContextGate({ children }: { children: ReactNode }) {
  const [params] = useSearchParams()
  const location = useLocation()
  // 工作台按路径保留退场页。旧页会看到新地址，但岗位只由新页读取。
  const [pagePath] = useState(location.pathname)
  const leaving = pagePath !== location.pathname
  const jobId = params.get('jobId')
  const userId = useUserStore((state) => state.currentUser?.id ?? null)
  const revision = useUserStore((state) => state.accountRevision)

  const [state, setState] = useState<{
    key: string
    error: string | null
    ready: boolean
  }>({ key: '', error: null, ready: false })

  const [attempt, setAttempt] = useState(0)

  const historyPage = isHistoryPage(location.pathname)
  const includeDescription = !historyPage && !isOptimizePage(location.pathname)

  const key = `${revision}:${userId}:${jobId}:${location.pathname}:${attempt}`

  useEffect(() => {
    // 退出中返回原页时也要重新核验，不能沿用上次的就绪状态。
    setState({ key, error: null, ready: false })

    if (leaving) return

    useJobContextStore.getState().setContext(null)

    if (!jobId) return

    const controller = new AbortController()
    let cancelled = false

    readJobContext(jobId, controller.signal, includeDescription)
      .then((context) => {
        if (cancelled) return

        useJobContextStore.getState().setContext(context)

        if (context.resumeId && context.resumeType)
          useCurrentResumeStore
            .getState()
            .setCurrentResume(context.resumeId, context.resumeType)

        if (!includeDescription && context.resumeId) {
          if (historyPage)
            prepareHistoryTarget(context.userId, jobId, context.resumeId)
          else prepareOptimizeReport(context.userId, jobId, context.resumeId)
        }

        setState({ key, error: null, ready: true })
      })
      .catch((error) => {
        if (!cancelled)
          setState({
            key,
            error: error instanceof Error ? error.message : '岗位加载失败',
            ready: false,
          })
      })

    return () => {
      cancelled = true
      controller.abort()
      useJobContextStore.getState().setContext(null)
    }
  }, [jobId, key, includeDescription, historyPage, leaving])

  if (!jobId) return children
  if (state.key !== key || (!state.ready && !state.error))
    return (
      <RouteSkeleton pathname={location.pathname} label='正在加载岗位信息' />
    )
  if (state.error)
    return (
      <div className='space-y-3 p-6'>
        <Alert variant='destructive'>
          <AlertTitle>岗位加载失败</AlertTitle>
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
        <div className='flex flex-wrap gap-2'>
          <Button onClick={() => setAttempt((value) => value + 1)}>重试</Button>
          <Button asChild variant='outline'>
            <Link to='/tracker'>返回求职跟进</Link>
          </Button>
        </div>
      </div>
    )

  const context = useJobContextStore.getState().context
  const requiresResume = !isResumeLibrary(location.pathname)

  if (requiresResume && !context?.resumeId)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>还没有准备中的简历</EmptyTitle>
          <EmptyDescription>请先选择或创建一份简历。</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild>
            <Link to={jobContextUrl('/resume', jobId)}>选择或创建简历</Link>
          </Button>
          <Button asChild variant='outline'>
            <Link to={jobContextUrl('/tracker', jobId)}>返回岗位</Link>
          </Button>
        </EmptyContent>
      </Empty>
    )

  return children
}

export { JobContextBar } from './bar'
