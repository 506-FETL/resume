import { backgroundFailure } from '@/lib/diagnostics'
import { preloadTrackerView } from '../lib/preload-view'
import { useCallback, useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import { toast } from 'sonner'
import {
  getTrackerAccountScope,
  finishTrackerVisit,
  isTrackerAccountScopeCurrent,
} from '@/modules/tracker/store/account-scope'
import useTrackerStore from '../store'
import { getTrackerLoadErrorMeta } from '@/modules/tracker/ui/load-error'

export function useTrackerJobs(mode: ViewMode) {
  const scope = useTrackerStore((state) => state.accountScope)

  const query = useTrackerStore(
    useShallow((state) => [
      state.showArchived,
      state.searchKeyword.trim(),
      state.filterStatus,
      mode === 'list' ? state.metricFilter : null,
      state.filterCompanyId,
      state.focusedOnly,
      state.groupByCompany,
      state.sortBy,
      state.sortDir,
    ]),
  )

  useEffect(() => {
    if (!scope.userId) return

    preloadTrackerView(mode).catch(backgroundFailure.script)
  }, [mode, scope])

  useEffect(() => {
    if (!scope.userId) return

    const store = useTrackerStore.getState()

    // 手机列表切回桌面看板也走这里，定位目标不参与分页查询。
    if (mode === 'board' && store.metricFilter)
      store.locateBoard(store.metricFilter)

    store.ensureJobsView(mode).catch(backgroundFailure.request)
  }, [mode, query, scope])

  const reload = useCallback(async () => {
    const requestScope = getTrackerAccountScope()

    if (useTrackerStore.getState().loading) return

    try {
      await useTrackerStore.getState().reloadJobs()
    } catch (error) {
      if (!isTrackerAccountScopeCurrent(requestScope)) return

      const { message, description } = getTrackerLoadErrorMeta(error)

      toast.error(message, { description })
    }
  }, [])

  const period = useTrackerStore((state) => state.queryPeriod)

  useEffect(() => {
    if (!scope.userId || !period) return

    // 同轮分页共用查询日期。跨本地午夜后连同统计一起刷新。
    const midnight = new Date(period.now).setHours(24, 0, 0, 0)

    const timer = setTimeout(() => {
      useTrackerStore.getState().reloadJobs().catch(backgroundFailure.request)
    }, midnight - Date.now())

    return () => clearTimeout(timer)
  }, [period, scope])

  useEffect(() => {
    const flush = () => {
      if (isTrackerAccountScopeCurrent(scope))
        useTrackerStore
          .getState()
          .flushPendingWorkflows()
          .catch(backgroundFailure.request)
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (
        !isTrackerAccountScopeCurrent(scope) ||
        !useTrackerStore.getState().hasPendingWorkflow()
      )
        return

      flush()
      event.preventDefault()
      event.returnValue = ''
    }

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', handleBeforeUnload)

      if (isTrackerAccountScopeCurrent(scope)) {
        finishTrackerVisit()
      }

      flush()
    }
  }, [scope])

  return { reload }
}
