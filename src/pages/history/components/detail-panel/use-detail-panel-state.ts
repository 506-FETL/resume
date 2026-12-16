import type { HistorySelection } from '../../types'
import { useRef, useState } from 'react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import type { OutgoingPaper } from './departing-paper'
import useHistoryStore from '../../store'

export type HistoryDetailPanelState = ReturnType<
  typeof useHistoryDetailPanelState
>

export function useHistoryDetailPanelState() {
  const documentRef = useRef<HTMLDivElement>(null)
  const departingRef = useRef<OutgoingPaper | null>(null)
  const reduced = useReducedMotion()

  const [selection, setSelection] = useState<{
    entry: HistorySelection
    direction?: 'left' | 'right'
  }>({ entry: 'current' })

  const selectedVersion = useHistoryStore(
    (s) => s.versions.find((v) => v.id === selection.entry) ?? null,
  )

  const selectedEntry: HistorySelection = selectedVersion?.id ?? 'current'

  function selectEntry(target: HistorySelection) {
    if (target === selectedEntry) return

    const { timelineVersions } = useHistoryStore.getState()

    const position = (id: HistorySelection) =>
      timelineVersions.findIndex((item) => item.id === id)

    // 在旧稿退出前量取纸张，避免卸载后宽度变为零。
    const pages = documentRef.current

    departingRef.current =
      !reduced &&
      pages?.dataset.paginationStatus === 'ready' &&
      pages.offsetWidth
        ? { pages, width: pages.offsetWidth, height: pages.offsetHeight }
        : null

    setSelection({
      entry: target,
      direction: position(target) > position(selectedEntry) ? 'right' : 'left',
    })
  }

  return {
    documentRef,
    departingRef,
    selectedEntry,
    selectedVersion,
    direction: selection.direction,
    selectEntry,
  }
}
