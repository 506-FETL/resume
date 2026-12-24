import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import type { AddJobController } from '../types'
import { Editor } from '../../job-editor/editor'
import { QuickCard } from './quick-card'

function QuickPortal({
  model,
  quick,
}: {
  model: AddJobController
  quick: ViewMode
}) {
  const slotId =
    'tracker-quick-slot-' +
    (quick === 'board' ? model.addInitialStatus : 'list')

  const [slot, setSlot] = useState<HTMLElement | null>(null)

  useLayoutEffect(() => {
    const target = document.getElementById(slotId)

    setSlot(target)

    if (target) return

    // 切换到折叠列时，先等看板展开该列再挂载快记。
    const observer = new MutationObserver(() => {
      const element = document.getElementById(slotId)

      if (!element) return

      observer.disconnect()
      setSlot(element)
    })

    observer.observe(document.body, { childList: true, subtree: true })

    return () => observer.disconnect()
  }, [slotId])

  return slot?.id === slotId
    ? createPortal(<QuickCard model={model} quick={quick} />, slot)
    : null
}

export function DesktopForm({
  model,
  view,
  quick,
}: {
  model: AddJobController
  view: ViewMode
  quick?: ViewMode
}) {
  return quick ? (
    <QuickPortal model={model} quick={quick} />
  ) : (
    <Editor model={model} board={view === 'board'} />
  )
}
