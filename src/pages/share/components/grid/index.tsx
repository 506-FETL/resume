import { useState } from 'react'
import type { Share, ShareSelection } from '../../types'
import LinkCard from '../card'

export default function Grid({
  shares,
  selection,
  split,
}: {
  shares: Share[]
  selection: ShareSelection
  split: boolean
}) {
  const [foldedId, setFoldedId] = useState<string>()

  return (
    <ul
      aria-label='分享记录'
      className='divide-y divide-border/80 border-y border-border/80'
    >
      {shares.map((share) => {
        const current = selection.currentId === share.id

        return (
          <li key={share.id}>
            <LinkCard
              share={share}
              current={current}
              open={current && foldedId !== share.id}
              split={split}
              onOpenChange={(next) => {
                if (next) selection.choose(share.id)

                setFoldedId(next ? undefined : share.id)
              }}
            />
          </li>
        )
      })}
    </ul>
  )
}
