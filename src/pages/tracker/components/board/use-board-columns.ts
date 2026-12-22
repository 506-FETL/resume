import type {
  ApplicationStatus,
  JobApplication,
} from '@/features/tracker/types'
import { useMemo } from 'react'
import {
  compareBoardJobs,
  projectBoardJob,
} from '@/features/tracker/board-order'
import { sortJobs } from '@/features/tracker/filtering'
import { BOARD_COLUMNS } from '../../const'
import useTrackerStore from '../../store'

export function useBoardColumns(jobs: JobApplication[]) {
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
      else
        groups[status] = sortJobs(
          column,
          sort,
          sort === 'company' || sort === 'followUp' ? 'asc' : 'desc',
        )
    }

    return groups
  }, [jobs, moves, sort])
}
