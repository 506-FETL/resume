import { AnimatePresence } from 'motion/react'
import { PresenceDiv } from '@/components/motion/presence-item'
import { CONTENT_SWITCH } from '@/lib/motion'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import type { RefObject } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useSourceList } from '@/modules/experience/flows/library/use-source-list'
import { useExperiencePageStore } from '../../store'
import SourceDetail from '../source-detail'

export default function ReadingView({
  backRef,
}: {
  backRef: RefObject<HTMLButtonElement | null>
}) {
  const sourceId = useExperiencePageStore((state) => state.sourceId)
  const versionId = useExperiencePageStore((state) => state.versionId)
  const blockId = useExperiencePageStore((state) => state.blockId)
  const query = useExperiencePageStore((state) => state.query)
  const filter = useExperiencePageStore((state) => state.filter)
  const offset = useExperiencePageStore((state) => state.offset)
  const { closeDetail } = useExperiencePageStore.getState()

  const reduced = useReducedMotion()
  const navigate = useNavigate()
  const location = useLocation()

  const { page } = useSourceList(
    query,
    offset,
    false,
    filter === 'all' ? undefined : filter,
  )

  const source = page?.items.find((item) => item.id === sourceId)

  function returnToLibrary() {
    closeDetail()

    if (
      location.search ||
      (location.state as { sourceId?: string } | null)?.sourceId
    )
      navigate('/experience', { replace: true, state: null })
  }

  return (
    <article className='relative flex min-h-0 min-w-0 flex-1 flex-col'>
      <Button
        ref={backRef}
        className='absolute left-0 top-1 z-10'
        variant='ghost'
        size='icon'
        aria-label='返回资料库'
        title='返回资料库'
        onClick={returnToLibrary}
      >
        <ArrowLeft />
      </Button>
      <AnimatePresence mode='wait' initial={false}>
        {sourceId && (
          <PresenceDiv
            className='flex min-h-0 flex-1 flex-col gap-3 sm:gap-4'
            key={`${sourceId}:${blockId ?? ''}`}
            initial={{ opacity: 0, y: reduced ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{
              opacity: 0,
              transition: {
                ...CONTENT_SWITCH.exit,
                duration: reduced ? 0 : CONTENT_SWITCH.exit.duration,
              },
            }}
            transition={{
              ...CONTENT_SWITCH.enter,
              duration: reduced ? 0 : CONTENT_SWITCH.enter.duration,
            }}
          >
            <SourceDetail
              sourceId={sourceId}
              versionId={versionId}
              blockId={blockId}
              listSource={source}
            />
          </PresenceDiv>
        )}
      </AnimatePresence>
    </article>
  )
}
