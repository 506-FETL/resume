import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import useTrackerStore from '../store'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { useTrackerRules } from '../utils/current'

export function useSortedJobs(jobs: JobApplication[]) {
  const rules = useTrackerRules()

  const { sortBy, sortDir, groupByCompany } = useTrackerStore(
    useShallow((state) => ({
      sortBy: state.sortBy,
      sortDir: state.sortDir,
      groupByCompany: state.groupByCompany,
    })),
  )

  const filteredJobs = useMemo(
    () => rules?.sortJobs(jobs, sortBy, sortDir) ?? jobs,
    [rules, jobs, sortBy, sortDir],
  )

  const displayJobs = useMemo(() => {
    if (!groupByCompany) return filteredJobs

    const groups = new Map<string, typeof filteredJobs>()

    for (const job of filteredJobs) {
      const group = groups.get(job.tracker_company_id) ?? []

      group.push(job)
      groups.set(job.tracker_company_id, group)
    }

    return [...groups.values()].flat()
  }, [filteredJobs, groupByCompany])

  return { displayJobs, groupByCompany }
}
