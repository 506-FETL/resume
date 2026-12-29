import type { MouseEventHandler } from 'react'
import type { ImportDraft } from '@/modules/resume/creation/contracts/drafts'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { DURATION, EASE } from '@/lib/motion'
import {
  getDraftRevision,
  loadImportDraft,
  subscribeDraft,
} from '@/modules/resume/creation/adapters/drafts'
import { preparationScope } from '@/lib/data/preparation-database'
import useUserStore from '@/modules/identity/store'

export default function ImportDraftNotice({
  onResume,
}: {
  onResume: MouseEventHandler<HTMLButtonElement>
}) {
  const reduceMotion = useReducedMotion()
  const userId = useUserStore((state) => state.currentUser?.id ?? null)

  const revision = useSyncExternalStore(subscribeDraft, getDraftRevision)

  const [saved, setSaved] = useState<{
    scope: string
    draft: ImportDraft | null
  } | null>(null)

  const scope = preparationScope(userId)

  useEffect(() => {
    let active = true

    loadImportDraft(scope)
      .then((draft) => {
        if (active) setSaved({ scope, draft })
      })
      .catch(() => {
        if (active) setSaved(null)
      })

    return () => {
      active = false
    }
  }, [scope, revision])

  const draft = saved?.scope === scope ? saved.draft : null
  const visible = Boolean(draft?.creation || draft?.sourceText)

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
            <p className='text-sm font-medium'>
              {draft?.creation ? '简历创建进度待确认' : '导入草稿'}
            </p>
            <p className='mt-1 text-xs text-muted-foreground'>
              {draft?.creation
                ? '草稿仅保存在此浏览器。'
                : '仅保存在此浏览器。'}
            </p>
          </div>
          <Button variant='outline' size='sm' onClick={onResume}>
            {draft?.creation ? '继续处理' : '继续导入'}
          </Button>
        </PresenceDiv>
      )}
    </AnimatePresence>
  )
}
