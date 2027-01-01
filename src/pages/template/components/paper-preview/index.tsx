import type { TemplateCardSummary } from '@/modules/template/contracts/source'
import type { MouseEvent, ReactNode } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Maximize2,
} from 'lucide-react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { PaperSkeleton } from '@/components/loading-skeleton'
import { Button } from '@/components/ui/button'
import { useTemplatePreview } from '@/modules/template/flows/catalog/hooks/use-template-preview'
import { useDebouncedValue } from '@/hooks/timing/use-debounce'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { exampleKey } from '@/modules/template/contracts/catalog-keys'
import { usePaper } from '../../hooks/use-paper'
import { useTemplatePrefetch } from '../../hooks/use-template-prefetch'
import { useTemplatePageStore } from '../../store'
import { TEMPLATE_PREFETCH_DELAY_MS } from '../../const'

function Sheet({
  direction,
  children,
}: {
  direction: number
  children: ReactNode
}) {
  const current = useIsPresent()

  return (
    <motion.div
      aria-hidden={!current || undefined}
      className='template-desk-paper pointer-events-none col-start-1 row-start-1 origin-bottom bg-background'
      style={{ zIndex: current ? 1 : 0 }}
      initial={
        direction
          ? {
              transform: `translateX(${direction * 16}%) rotate(${direction * 1.6}deg) scale(1)`,
            }
          : false
      }
      animate={{ transform: 'translateX(0%) rotate(0deg) scale(1)' }}
      exit='leave'
      variants={{
        leave: (to: number) => ({
          transform: `translateX(${-to * 2}%) rotate(0deg) scale(0.94)`,
          transition: { duration: to ? DURATION.base : 0, ease: EASE.out },
        }),
      }}
      transition={{
        duration: direction ? DURATION.slow : 0,
        ease: EASE.out,
      }}
    >
      {children}
    </motion.div>
  )
}

export default function PaperPreview({
  item,
  previous,
  next,
  direction,
}: {
  item: TemplateCardSummary
  previous?: () => void
  next?: () => void
  direction: number
}) {
  const reduced = useReducedMotion()
  const { example, thumbnail, preview } = usePaper(item)
  const prefetch = useTemplatePrefetch(item, example)
  const small = useTemplatePreview(thumbnail, true)
  const hash = preview?.asset.hash
  const hasLarge = !!hash && hash !== thumbnail?.asset.hash
  const stable = useDebouncedValue(hash, TEMPLATE_PREFETCH_DELAY_MS)
  const large = useTemplatePreview(preview, hasLarge && hash === stable)
  const url = large.url ?? small.url
  const source = hasLarge ? large : small
  const error = source.status === 'error'

  const paper = url ? (
    <img
      src={url}
      alt={item.name + '首页'}
      className='size-full object-contain'
    />
  ) : error || !thumbnail ? (
    <div className='flex h-full items-center justify-center text-sm text-muted-foreground'>
      暂无首页预览
    </div>
  ) : (
    <PaperSkeleton label='正在加载模板首页' />
  )

  function open(event: MouseEvent<HTMLButtonElement>) {
    useTemplatePageStore
      .getState()
      .showPreview(item, example, event.currentTarget)
  }

  return (
    <section aria-label='模板首页' className='flex h-full min-h-0 flex-col'>
      <header className='flex h-16 shrink-0 items-center justify-between gap-2 px-5 xl:h-[4.75rem] xl:px-6'>
        <h2
          aria-live='polite'
          className='min-w-0 truncate text-[17px] font-semibold'
          title={item.name}
        >
          {item.name}
        </h2>
        <div className='flex shrink-0 items-center gap-1'>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='上一套模板'
            aria-disabled={!previous}
            className='aria-disabled:opacity-35'
            onClick={previous}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='下一套模板'
            aria-disabled={!next}
            className='aria-disabled:opacity-35'
            onClick={next}
          >
            <ChevronRight />
          </Button>
          <span aria-hidden className='mx-1.5 h-4 w-px bg-border' />
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='放大预览'
            onClick={open}
            {...prefetch}
          >
            <Maximize2 />
          </Button>
        </div>
      </header>
      <div className='template-desk isolate overflow-clip'>
        <div className='relative grid'>
          {reduced ? (
            <div className='template-desk-paper bg-background'>{paper}</div>
          ) : (
            <AnimatePresence initial={false} custom={direction}>
              <Sheet
                key={`${item.templateId}:${item.currentVersion}:${exampleKey(example)}`}
                direction={direction}
              >
                {paper}
              </Sheet>
            </AnimatePresence>
          )}
          <Button
            type='button'
            tabIndex={-1}
            variant='ghost'
            aria-label={'放大' + item.name}
            onClick={open}
            className='absolute inset-0 z-10 size-full cursor-zoom-in rounded-none border-0 p-0 hover:bg-transparent dark:hover:bg-transparent'
          />
        </div>
      </div>
      <footer className='flex min-h-20 shrink-0 items-center justify-between gap-4 px-5 py-4 xl:px-6'>
        {error ? (
          <div
            role='alert'
            className='flex flex-wrap items-center gap-1 text-xs text-muted-foreground'
          >
            {url ? '高清预览加载失败' : '首页加载失败'}
            <Button variant='ghost' size='xs' onClick={source.retry}>
              重试
            </Button>
          </div>
        ) : (
          <p
            className='line-clamp-2 text-[13px] leading-[1.7] wrap-anywhere text-muted-foreground'
            title={item.description}
          >
            {item.description}
          </p>
        )}
        <Button onClick={open} {...prefetch}>
          完整预览
          <ArrowUpRight />
        </Button>
      </footer>
    </section>
  )
}
