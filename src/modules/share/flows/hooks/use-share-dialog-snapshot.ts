import { createContext, use, useLayoutEffect, useState } from 'react'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'

export const ShareDialogRowsContext = createContext<
  readonly ResumeShareRecord[]
>([])

// 在一次确认期间固定所见内容和修订。退出动效仍展示原记录，重开才取最新值。
export function useShareDialogSnapshot(open: boolean, id: string | null) {
  const current =
    use(ShareDialogRowsContext).find((share) => share.id === id) ?? null

  const [snapshot, setSnapshot] = useState<{
    active: boolean
    share: ResumeShareRecord
  } | null>(null)

  const retained =
    snapshot?.share.id === id &&
    (!open || snapshot.share.user_id === current?.user_id)
      ? snapshot
      : null

  useLayoutEffect(() => {
    if (!open) {
      if (snapshot?.active) setSnapshot({ ...snapshot, active: false })

      return
    }
    if (!retained?.active && current)
      setSnapshot({ active: true, share: current })
  }, [open, current, retained, snapshot])

  if (!open) return retained?.share ?? null

  return retained?.active ? retained.share : current
}
