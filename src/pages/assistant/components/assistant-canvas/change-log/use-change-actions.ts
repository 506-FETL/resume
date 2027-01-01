import { invalidateCanvasSnapshot } from '../../../hooks/canvas/canvas-resources'
import { replayChanges, runCanvasWrite } from './writes'
import type { CanvasChange, CanvasModel } from '../../../types'
import { useState } from 'react'
import { toast } from 'sonner'
import useAssistantStore from '@/modules/assistant/store'

export function useChangeActions(model: CanvasModel) {
  const running = useAssistantStore((state) => state.runPhase !== 'idle')
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [undoAllPending, setUndoAllPending] = useState(false)
  const [reapplyPending, setReapplyPending] = useState(false)

  const isUndoneItem = (change: CanvasChange): boolean => Boolean(change.undone)

  const replay = (undo: boolean, single?: CanvasChange) => {
    const selected = (single ? [single] : model.writes).flatMap((change) =>
      change.resumeId &&
      change.undo &&
      change.state === 'result' &&
      change.detail?.kind === 'diff' &&
      isUndoneItem(change) !== undo
        ? [
            {
              id: change.id,
              resumeId: change.resumeId,
              sectionKey: change.undo.sectionKey,
              before: change.detail.before,
              after: change.detail.after,
            },
          ]
        : [],
    )

    if (!selected.length) return

    const action = undo ? '撤销' : '重新应用'
    const setBusy = undo ? setUndoAllPending : setReapplyPending

    return runCanvasWrite(async (run) => {
      if (single) setPendingId(single.id)
      else setBusy(true)

      try {
        const result = await replayChanges(run, selected, undo)
        const count = result.completed.length

        if (count || result.applied) invalidateCanvasSnapshot()
        if (result.stopped) {
          const title = model.writes.find(
            (item) => item.id === result.stopped,
          )?.title

          const reason =
            result.error instanceof Error
              ? result.error.message
              : '请先核对消息保存结果。'

          toast.error(
            single
              ? `${action}未完成`
              : `已${action} ${count} 项，在「${title ?? '原修改'}」处停止`,
            {
              description: result.applied
                ? `简历已更新，记录待核对。${reason}`
                : reason,
            },
          )

          return
        }

        toast.success(
          single ? `已${action}该修改` : `已${action} ${count} 项修改`,
        )
      } finally {
        if (single) setPendingId(null)
        else setBusy(false)
      }
    }, single?.resumeId)
  }

  const handleUndo = (change: CanvasChange) => replay(true, change)
  const handleRedo = (change: CanvasChange) => replay(false, change)
  const handleUndoAll = () => replay(true)
  const handleReapplyAll = () => replay(false)

  return {
    running,
    pendingId,
    undoAllPending,
    reapplyPending,
    isUndoneItem,
    handleUndo,
    handleRedo,
    handleUndoAll,
    handleReapplyAll,
  }
}
