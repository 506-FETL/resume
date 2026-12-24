import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import { useMemo } from 'react'
import {
  compareBoardJobs,
  projectBoardJob,
} from '@/modules/tracker/domain/process/board-order'
import { sortJobs } from '@/modules/tracker/domain/process/filtering'
import { BOARD_COLUMNS } from '../../const'
import useTrackerStore from '../../store'

export function useBoardColumns(jobs: JobApplication[]) {
  const period = useTrackerStore((state) => state.queryPeriod)
  const moves = useTrackerStore((state) => state.boardMoves)
  const sort = useTrackerStore((state) => state.boardSort)

  return useMemo(() => {
    const groups = Object.fromEntries(
      BOARD_COLUMNS.map((column) => [column.status, [] as JobApplication[]]),
    ) as Record<ApplicationStatus, JobApplication[]>

    for (const row of jobs) {
      const job = projectBoardJob(row, moves)

      groups[job.status].push(job)
    }

    for (const { status } of BOARD_COLUMNS) {
      const column = groups[status]

      if (sort === 'manual') column.sort(compareBoardJobs)
      else if (period)
        groups[status] = sortJobs(
          period,
          column,
          sort,
          sort === 'company' || sort === 'followUp' ? 'asc' : 'desc',
        )
    }

    return groups
  }, [period, jobs, moves, sort])
}
