import { useLayoutEffect } from 'react'
import useTrackerStore from '../../store'

export function useQuickLocation() {
  const stage = useTrackerStore((state) =>
    state.quickAdd ? state.addInitialStatus : null,
  )

  useLayoutEffect(() => {
    if (!stage) return

    const row = document.getElementById('tracker-quick-slot-' + stage)

    if (!row) useTrackerStore.getState().locateStage(stage)

    const frame = requestAnimationFrame(() => {
      const slot = document.getElementById('tracker-quick-slot-' + stage)
      const column = slot?.closest<HTMLElement>('[data-stage-column]')

      if (slot?.parentElement) slot.parentElement.scrollTop = 0

      column?.scrollIntoView({
        behavior: 'instant',
        inline: 'nearest',
        block: 'nearest',
      })
    })

    return () => cancelAnimationFrame(frame)
  }, [stage])
}
