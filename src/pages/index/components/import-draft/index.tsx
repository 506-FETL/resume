import type { MouseEventHandler } from 'react'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { DURATION, EASE } from '@/lib/motion'
import { importDraftQuery } from '@/modules/resume/creation/adapters/drafts'
import { preparationScope } from '@/lib/data/preparation-database'
import useUserStore from '@/modules/identity/store'

export default function ImportDraftNotice({
  onResume,
}: {
  onResume: MouseEventHandler<HTMLButtonElement>
}) {
  const reduceMotion = useReducedMotion()
  const userId = useUserStore((state) => state.currentUser?.id ?? null)

  const { data: visible } = useQuery(
    {
      ...importDraftQuery(preparationScope(userId)),
      select: (draft) => Boolean(draft?.sourceText),
    },
    client,
  )

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <PresenceDiv
          initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{
            opacity: 0,
            transition: { duration: reduceMotion ? 0 : DURATION.fast },
          }}
          transition={{
            duration: reduceMotion ? 0 : DURATION.base,
            ease: EASE.out,
          }}
          className='flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4'
        >
          <div className='min-w-0'>
            <p className='text-sm font-medium'>导入草稿</p>
            <p className='mt-1 text-xs text-muted-foreground'>
              仅保存在此浏览器。
            </p>
          </div>
          <Button variant='outline' size='sm' onClick={onResume}>
            继续导入
          </Button>
        </PresenceDiv>
      )}
    </AnimatePresence>
  )
}
