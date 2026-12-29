import { useSharedLayoutId } from '@/hooks/rendering/use-shared-layout-id'
import { Columns2, RotateCcw } from 'lucide-react'
import type { MouseEventHandler } from 'react'
import { motion } from 'motion/react'
import { useShallow } from 'zustand/react/shallow'
import { TemplateFilterSkeleton } from '@/app/page-skeletons/template'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { useTemplateGalleryCatalog } from '@/modules/template/store/gallery-catalog'
import { useTemplatePageStore } from '../../store'

function CategorySelect({
  options,
  value,
  onChange,
  layout = false,
}: {
  options: string[]
  value: string | null
  onChange: (value: string | null) => void
  layout?: boolean
}) {
  const reduced = useReducedMotion()
  const all = layout ? '全部布局' : '全部风格'

  return (
    <Select
      value={value ? '=' + value : '*'}
      onValueChange={(key) => onChange(key === '*' ? null : key.slice(1))}
    >
      <SelectTrigger
        aria-label={layout ? '排版布局' : '模板风格'}
        className='max-w-36 min-w-0 border-transparent px-2 shadow-none hover:bg-muted focus-visible:ring-2 dark:bg-transparent'
        style={reduced ? { transitionDuration: '0s' } : undefined}
      >
        {layout && (
          <Columns2 aria-hidden className='size-3.5 text-muted-foreground' />
        )}
        <SelectValue placeholder={all} className='min-w-0 truncate' />
      </SelectTrigger>
      <SelectContent
        position='popper'
        align='end'
        className='max-h-[min(20rem,var(--radix-select-content-available-height))] max-w-[min(20rem,calc(100vw-2rem))]'
        style={reduced ? { animationDuration: '0s' } : undefined}
      >
        <SelectItem value='*'>{all}</SelectItem>
        {options.map((opt) => (
          <SelectItem
            key={opt}
            value={'=' + opt}
            className='whitespace-normal wrap-anywhere'
          >
            {opt}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export default function TemplateFilters({
  onReset,
}: {
  onReset: MouseEventHandler<HTMLButtonElement>
}) {
  const facets = useTemplateGalleryCatalog((state) => state.facets)

  const { styleFilter, layoutFilter } = useTemplatePageStore(
    useShallow(({ styleFilter, layoutFilter }) => ({
      styleFilter,
      layoutFilter,
    })),
  )

  const { setStyleFilter, setLayoutFilter } = useTemplatePageStore.getState()

  const reduced = useReducedMotion()
  const highlightId = useSharedLayoutId()

  if (facets.status === 'error')
    return (
      <div
        role='alert'
        className='flex items-center gap-1 text-xs text-destructive'
      >
        筛选选项加载失败
        <Button
          variant='ghost'
          size='xs'
          onClick={() => useTemplateGalleryCatalog.getState().loadFacets(true)}
        >
          重试
        </Button>
      </div>
    )
  if (facets.status !== 'ready') return <TemplateFilterSkeleton />

  const { styles, layouts } = facets.data
  const compact = styles.length > 3 || styles.some((name) => name.length > 4)

  return (
    <div
      role='group'
      aria-label='筛选模板'
      className='flex max-w-full min-w-0 flex-wrap items-center gap-2 text-sm'
    >
      {styles.length > 0 &&
        (compact ? (
          <CategorySelect
            options={styles}
            value={styleFilter}
            onChange={setStyleFilter}
          />
        ) : (
          <div
            role='group'
            aria-label='模板风格'
            className='flex min-w-0 flex-wrap gap-0.5'
          >
            {[null, ...styles].map((style) => {
              const current = styleFilter === style

              return (
                <Button
                  key={style ?? ''}
                  variant='ghost'
                  aria-pressed={current}
                  onClick={() => setStyleFilter(style)}
                  className={cn(
                    'relative isolate h-9 px-2.5 font-medium focus-visible:ring-2',
                    !current && 'text-muted-foreground',
                  )}
                  style={reduced ? { transitionDuration: '0s' } : undefined}
                >
                  {current && (
                    <motion.span
                      aria-hidden
                      layoutId={reduced ? undefined : highlightId}
                      className='absolute inset-0 -z-10 rounded-lg bg-muted'
                      transition={{
                        duration: reduced ? 0 : DURATION.base,
                        ease: EASE.out,
                      }}
                    />
                  )}
                  {style ?? '全部'}
                </Button>
              )
            })}
          </div>
        ))}
      {layouts.length > 0 && (
        <>
          {styles.length > 0 && (
            <span aria-hidden className='h-4 w-px shrink-0 bg-border' />
          )}
          <CategorySelect
            layout
            options={layouts}
            value={layoutFilter}
            onChange={setLayoutFilter}
          />
          {styleFilter && layoutFilter && (
            <Button
              variant='ghost'
              size='icon-xs'
              aria-label='重置筛选'
              title='重置筛选'
              className='-ml-1 text-muted-foreground'
              onClick={onReset}
            >
              <RotateCcw />
            </Button>
          )}
        </>
      )}
    </div>
  )
}
