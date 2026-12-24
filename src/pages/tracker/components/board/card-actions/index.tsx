import type { ReactNode } from 'react'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import type { CardActions, DeleteTarget } from './context'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import useTrackerStore from '../../../store'
import { CardActionsContext } from './context'
import { DeleteCardDialog } from './delete-card-dialog'

interface Props {
  children: ReactNode
  columns: Record<ApplicationStatus, JobApplication[]>
  onMove: CardActions['move']
}

export function BoardCardActions({ children, columns, onMove }: Props) {
  const latestRef = useRef({ columns, onMove })
  const anchorRef = useRef<string | null>(null)
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null)

  // 仅在操作时读取当前列顺序。单张卡片变化不应让所有卡片重绘。
  useLayoutEffect(() => {
    latestRef.current = { columns, onMove }
  }, [columns, onMove])

  const actions = useMemo<CardActions>(
    () => ({
      move: (id, status) => latestRef.current.onMove(id, status),
      requestDelete: setDeleting,
      select(job, extend) {
        const { selectedIds, selectBoardJobs } = useTrackerStore.getState()
        const selected = !selectedIds.has(job.id)

        if (extend && anchorRef.current && selectedIds.has(anchorRef.current)) {
          const rows = latestRef.current.columns[job.status]
          const from = rows.findIndex((row) => row.id === anchorRef.current)
          const to = rows.findIndex((row) => row.id === job.id)

          if (from >= 0 && to >= 0) {
            const range = rows.slice(Math.min(from, to), Math.max(from, to) + 1)

            selectBoardJobs(
              range.map((row) => row.id),
              selected,
            )

            return
          }
        }

        anchorRef.current = selected ? job.id : null
        selectBoardJobs([job.id], selected)
      },
    }),
    [],
  )

  return (
    <CardActionsContext value={actions}>
      {children}
      {deleting && (
        <DeleteCardDialog
          target={deleting}
          onClosed={() => setDeleting(null)}
        />
      )}
    </CardActionsContext>
  )
}
