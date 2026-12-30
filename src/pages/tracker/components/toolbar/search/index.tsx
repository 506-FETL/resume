import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { TRACKER_SEARCH_INPUT_ID } from '../../../const'
import { useTrackerFilterActions } from '../../../hooks/use-tracker-filter-actions'
import useTrackerStore from '../../../store'

export function TrackerSearch() {
  const keyword = useTrackerStore((state) => state.searchKeyword)
  const local = useTrackerStore((state) => state.baseScopeComplete)
  const [draft, setDraft] = useState(keyword)
  const [composing, setComposing] = useState(false)
  const previousKeywordRef = useRef(keyword)
  const reduce = useReducedMotion()
  const { clearSearch } = useTrackerFilterActions()

  useEffect(() => {
    if (previousKeywordRef.current !== keyword) {
      previousKeywordRef.current = keyword
      setDraft(keyword)

      return
    }

    if (composing || draft === keyword) return
    if (local || !draft) {
      useTrackerStore.getState().setSearchKeyword(draft)

      return
    }

    const timer = setTimeout(
      () => useTrackerStore.getState().setSearchKeyword(draft),
      180,
    )

    return () => clearTimeout(timer)
  }, [composing, draft, keyword, local])

  return (
    <div className='relative min-w-0 flex-1'>
      <Search className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground @max-[184px]/board-search:hidden' />
      <Input
        id={TRACKER_SEARCH_INPUT_ID}
        type='search'
        aria-label='搜索职位'
        value={draft}
        placeholder='搜索职位或公司'
        className='h-[34px] rounded-lg border-0 pl-9 pr-9 shadow-none placeholder-shown:pr-1 @max-[184px]/board-search:pl-2 dark:bg-transparent [&::-webkit-search-cancel-button]:appearance-none'
        onChange={(event) => setDraft(event.target.value)}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={() => setComposing(false)}
      />
      <AnimatePresence initial={false}>
        {draft && (
          <PresenceDiv
            className='absolute top-px right-1'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : DURATION.fast }}
          >
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label='清空搜索'
              onClick={() => {
                setDraft('')
                clearSearch()
              }}
            >
              <X className='size-3.5' />
            </Button>
          </PresenceDiv>
        )}
      </AnimatePresence>
    </div>
  )
}
