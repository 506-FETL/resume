import type { TemplateCardSummary } from '@/lib/resume-template/source/types'
import { Check } from 'lucide-react'
import { motion } from 'motion/react'
import { memo } from 'react'
import { Button } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { SPRING } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { usePaper } from '../../hooks/use-paper'
import { useTemplatePrefetch } from '../../hooks/use-template-prefetch'
import { useTemplatePageStore } from '../../store'
import CardPreview from '../card-preview'

function TemplateCard({
  item,
  index,
  split,
  current,
  selectionGroup,
  onSelect,
}: {
  item: TemplateCardSummary
  index: number
  split: boolean
  current: boolean
  selectionGroup?: string
  onSelect: (id: string) => void
}) {
  const { example, thumbnail } = usePaper(item)
  const prefetch = useTemplatePrefetch(item, example, split)
  const reduced = useReducedMotion()
  const selected = split && current

  function open(trigger: HTMLButtonElement) {
    useTemplatePageStore.getState().showPreview(item, example, trigger)
  }

  return (
    <motion.article
      layout={reduced ? false : 'position'}
      layoutDependency={index}
      transition={{ layout: SPRING.layout }}
      className='group relative min-w-0 bg-background data-current:z-10'
      data-current={selected || undefined}
    >
      <div className='template-frame'>
        <div
          className={cn(
            'template-sheet',
            !reduced &&
              'transition-transform duration-(--ui-motion-base) ease-(--ui-motion-enter-ease)',
            !reduced &&
              (selected
                ? 'scale-[1.035]'
                : '[@media(hover:hover)_and_(pointer:fine)]:group-hover:-translate-y-0.5'),
          )}
        >
          <CardPreview item={item} example={example} preview={thumbnail} />
        </div>
        {selected && (
          <motion.span
            key={selectionGroup}
            aria-hidden
            layoutId={
              reduced || !selectionGroup
                ? undefined
                : 'template-selection-' + selectionGroup
            }
            transition={SPRING.layout}
            className='pointer-events-none absolute inset-0 z-10 rounded-[inherit] ring-[1.5px] ring-foreground'
          >
            <span className='absolute -top-px right-3 flex h-[26px] w-5 justify-center bg-[#ffc439] pt-1 text-black [clip-path:polygon(0_0,100%_0,100%_100%,50%_82%,0_100%)]'>
              <Check className='size-3.5' />
            </span>
          </motion.span>
        )}
      </div>
      <div className='mt-2.5 flex items-baseline justify-between gap-2 text-[13px] leading-5'>
        <h2
          className={cn(
            'min-w-0 truncate',
            selected ? 'font-semibold' : 'font-medium text-foreground/85',
          )}
          title={item.name}
        >
          {item.name}
        </h2>
        <span
          className='max-w-[40%] shrink-0 truncate text-xs text-muted-foreground'
          title={item.category.layout}
        >
          {item.category.layout}
        </span>
      </div>
      <Button
        type='button'
        variant='ghost'
        aria-label={`预览${item.name}`}
        aria-pressed={split ? current : undefined}
        tabIndex={split && !current ? -1 : 0}
        data-template-preview-trigger={item.templateId}
        {...prefetch}
        onKeyDown={(event) => {
          if (split && event.key === 'Enter') {
            event.preventDefault()
            open(event.currentTarget)
          }
        }}
        onClick={(event) => {
          onSelect(item.templateId)

          if (!split) open(event.currentTarget)
        }}
        className='absolute inset-0 h-full w-full cursor-pointer rounded-lg border-0 p-0 hover:bg-transparent focus-visible:ring-2 dark:hover:bg-transparent'
        style={reduced ? { transitionDuration: '0s' } : undefined}
      />
    </motion.article>
  )
}

export default memo(TemplateCard)
