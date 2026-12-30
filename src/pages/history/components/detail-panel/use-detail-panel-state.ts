import type { HistorySelection } from '../../types'
import { useRef, useState } from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import type { OutgoingPaper } from './departing-paper'
import useHistory from '../../store'

export type HistoryDetailPanelState = ReturnType<
  typeof useHistoryDetailPanelState
>

// 卸载后读不到尺寸，连续选稿还要接住上一张尚未落正的纸面。
function capturePaper(pages: HTMLDivElement | null): OutgoingPaper | null {
  if (pages?.dataset.paginationStatus !== 'ready' || !pages.offsetWidth)
    return null

  const face = pages.closest('.history-paper-face')
  const stack = face?.parentElement

  if (!face || !stack) return null

  const { transform, opacity } = getComputedStyle(face)

  if (opacity === '0') return null

  return {
    pages,
    width: pages.offsetWidth,
    height: pages.offsetHeight,
    top: stack.getBoundingClientRect().top,
    transform,
    opacity,
  }
}

export function useHistoryDetailPanelState() {
  const documentRef = useRef<HTMLDivElement>(null)
  const departingRef = useRef<OutgoingPaper | null>(null)
  const reduced = useReducedMotion()

  const [direction, setDirection] = useState<'left' | 'right'>()

  const {
    timelineVersions,
    latestEntry,
    selected: selectedVersion,
    setSelected,
  } = useHistory()

  const selectedEntry: HistorySelection = selectedVersion?.id ?? 'current'

  function selectEntry(target: HistorySelection, source?: 'arrow-key') {
    if (target === selectedEntry) return

    const row =
      timelineVersions.find((item) => item.id === target) ??
      (latestEntry?.id === target ? latestEntry : null)

    setSelected(row)

    if (reduced || source === 'arrow-key') {
      departingRef.current = null
      setDirection(undefined)

      return
    }

    const position = (id: HistorySelection) =>
      timelineVersions.findIndex((item) => item.id === id)

    departingRef.current = capturePaper(documentRef.current)

    setDirection(position(target) > position(selectedEntry) ? 'right' : 'left')
  }

  return {
    documentRef,
    departingRef,
    selectedEntry,
    selectedVersion,
    direction,
    selectEntry,
  }
}
