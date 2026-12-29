import { useLayoutEffect, useState } from 'react'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import useUserStore from '@/modules/identity/store'
import { useCurrentShare } from '@/modules/share/store'

// 在一次确认期间固定所见内容和修订。退出动效仍展示原记录，重开才取最新值。
export function useShareDialogSnapshot(open: boolean, id: string | null) {
  const account = useUserStore((state) => state.accountRevision)
  const current = useCurrentShare(open ? id : null)

  const [snapshot, setSnapshot] = useState<{
    account: number
    active: boolean
    share: ResumeShareRecord
  } | null>(null)

  const retained =
    snapshot?.share.id === id && snapshot.account === account ? snapshot : null

  useLayoutEffect(() => {
    if (!open) {
      if (snapshot?.active) setSnapshot({ ...snapshot, active: false })

      return
    }
    if (!retained?.active && current)
      setSnapshot({ account, active: true, share: current })
  }, [account, open, current, retained, snapshot])

  if (!open) return retained?.share ?? current

  return retained?.active ? retained.share : current
}
