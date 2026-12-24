import { memo, type RefObject } from 'react'
import { AnimatePresence } from 'motion/react'
import { PresenceDiv } from '@/components/motion/presence-item'
import { DURATION, EASE, staggerDelay } from '@/lib/motion'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import type { ExperienceSource } from '@/modules/experience/contracts/types'
import type { ExperienceView } from '../../types'
import {
  EXPERIENCE_GRID_CLASS,
  EXPERIENCE_MONTH_CLASS,
} from '@/modules/experience/ui/appearance'
import { groupArchiveMonths } from '../../utils'
import SourceItem from '../source-item'
import MonthLabel from './month-label'

export const LibraryRows = memo(function LibraryRows({
  items,
  visitedSourcesRef,
  scrollRef,
  view,
  disabled,
}: {
  items: ExperienceSource[]
  visitedSourcesRef: RefObject<Set<string>>
  scrollRef: RefObject<HTMLDivElement | null>
  view: ExperienceView
  disabled: boolean
}) {
  const reduced = useReducedMotion()

  const months = groupArchiveMonths(items)

  return (
    <AnimatePresence initial={false} mode='popLayout'>
      {months.map(({ year, month, sources }) => (
        <PresenceDiv
          key={year + '-' + month}
          className={EXPERIENCE_MONTH_CLASS}
          layout={reduced ? false : 'position'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : DURATION.fast, ease: EASE.out }}
        >
          <MonthLabel year={year} month={month} />
          <div
            className={
              view === 'grid'
                ? EXPERIENCE_GRID_CLASS
                : 'relative min-w-0 divide-y divide-border/50'
            }
          >
            <AnimatePresence mode='popLayout'>
              {sources.map((source, index) => (
                <PresenceDiv
                  key={source.id}
                  className='min-w-0'
                  layout={reduced ? false : 'position'}
                  initial={
                    reduced || visitedSourcesRef.current.has(source.id)
                      ? false
                      : { opacity: 0, y: 4 }
                  }
                  animate={{ opacity: 1, y: 0 }}
                  exit={{
                    opacity: 0,
                    transition: {
                      duration: reduced ? 0 : DURATION.fast,
                      ease: EASE.out,
                      delay: 0,
                    },
                  }}
                  transition={{
                    duration: reduced ? 0 : DURATION.base,
                    ease: EASE.out,
                    delay:
                      reduced || visitedSourcesRef.current.has(source.id)
                        ? 0
                        : staggerDelay(Math.min(index, 5), 0.016),
                  }}
                >
                  <SourceItem
                    source={source}
                    view={view}
                    disabled={disabled}
                    scrollRef={scrollRef}
                  />
                </PresenceDiv>
              ))}
            </AnimatePresence>
          </div>
        </PresenceDiv>
      ))}
    </AnimatePresence>
  )
})
