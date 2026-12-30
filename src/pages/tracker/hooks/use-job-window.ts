import { useCallback, useMemo, useState, useLayoutEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import useTrackerStore from '../store'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'

export function useJobWindow(
  jobs: JobApplication[],
  status?: ApplicationStatus,
  incoming?: string,
) {
  const key = status ?? 'list'
  const size = status ? 12 : 32
  const [limit, setLimit] = useState(size)
  const expandedForRef = useRef<string | undefined>(undefined)

  // 跨列插入在当前窗口末尾时，先展示落点，再保留本地扩出的那一行。
  const visible = incoming && jobs[limit]?.id === incoming ? limit + 1 : limit

  useLayoutEffect(() => {
    if (!incoming) {
      expandedForRef.current = undefined

      return
    }
    if (expandedForRef.current === incoming || jobs.length <= limit) return
    if (!jobs.slice(0, limit + 1).some((job) => job.id === incoming)) return

    expandedForRef.current = incoming
    setLimit(limit + 1)
  }, [incoming, jobs, limit])

  const { more, error, loading } = useTrackerStore(
    useShallow((state) => ({
      more: Boolean(state.pageMore[key]),
      error: state.pageErrors[key],
      loading: Boolean(state.pageLoading[key]),
    })),
  )

  const rows = useMemo(
    () => (jobs.length > visible ? jobs.slice(0, visible) : jobs),
    [jobs, visible],
  )

  const local = visible < jobs.length

  const advance = useCallback(() => {
    if (local) setLimit(limit + size)
    else if (more && !loading) {
      useTrackerStore
        .getState()
        .loadMoreJobs(status)
        .then(() => {
          if (!useTrackerStore.getState().pageErrors[key])
            setLimit(limit + size)
        })
        .catch(() => {})
    }
  }, [key, limit, loading, local, more, size, status])

  return { rows, more: local || more, error, loading, advance }
}
