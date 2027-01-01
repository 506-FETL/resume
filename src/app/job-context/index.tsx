import type { ReactNode } from 'react'
import { useLayoutEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { RouteSkeleton } from '@/app/route-skeleton'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Empty,
  EmptyContent,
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
  const jobId = leaving ? null : params.get('jobId')
  const userId = useUserStore((state) => state.currentUser?.id ?? null)
  const authStatus = useUserStore((state) => state.authStatus)
  const authReady = authStatus !== 'unknown'

  const historyPage = isHistoryPage(location.pathname)
  const includeDescription = !historyPage && !isOptimizePage(location.pathname)

  const { data, error, isFetching, refetch } = useQuery(
    {
      queryKey: ['job-context', userId, jobId, includeDescription],
      enabled: !!jobId && authReady,
      queryFn: ({ signal }) =>
        readJobContext(jobId!, signal, includeDescription),
    },
    workspaceQueryClient,
  )

  const context = useJobContextStore((state) => state.context)

  useLayoutEffect(() => {
    if (!jobId || !authReady || isFetching || error || !data) return

    useJobContextStore.getState().setContext(data)

    if (data.resumeId) {
      useCurrentResumeStore.getState().setCurrentResume(data.resumeId)

      if (historyPage) prepareHistoryTarget(data.userId, data.resumeId)
      else if (!includeDescription)
        prepareOptimizeReport(data.userId, data.resumeId)
    }

    return () => useJobContextStore.getState().setContext(null)
  }, [
    authReady,
    data,
    jobId,
    isFetching,
    error,
    historyPage,
    includeDescription,
  ])

  if (!jobId) return children
  if (!authReady)
    return (
      <RouteSkeleton pathname={location.pathname} label='正在加载岗位信息' />
    )
  if (error)
    return (
      <div className='space-y-3 p-6'>
        <Alert variant='destructive'>
          <AlertTitle>岗位加载失败</AlertTitle>
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
        <div className='flex flex-wrap gap-2'>
          <Button onClick={() => refetch()}>重试</Button>
          <Button asChild variant='outline'>
            <Link to='/tracker'>返回求职跟进</Link>
          </Button>
        </div>
      </div>
    )

  if (isFetching || context?.id !== jobId || context.userId !== userId)
    return (
      <RouteSkeleton pathname={location.pathname} label='正在加载岗位信息' />
    )

  const requiresResume = !isResumeLibrary(location.pathname)

  if (requiresResume && !context?.resumeId)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>还没有准备中的简历</EmptyTitle>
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
