import { ChevronDown, Columns2, Palette, SlidersHorizontal } from 'lucide-react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { TemplateFilterOptionsSkeleton } from '@/components/page-skeletons/template'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { useTemplateGalleryCatalog } from '@/store/resume-template/gallery-catalog'
import { useTemplatePageStore } from '../../store.ts'

export default function TemplateFilters() {
  const facets = useTemplateGalleryCatalog((state) => state.facets)
  const loadFacets = useTemplateGalleryCatalog((state) => state.loadFacets)

  const {
    styleFilter,
    layoutFilter,
    setStyleFilter,
    setLayoutFilter,
    resetFilters,
  } = useTemplatePageStore(
    useShallow(
      ({
        styleFilter,
        layoutFilter,
        setStyleFilter,
        setLayoutFilter,
        resetFilters,
      }) => ({
        styleFilter,
        layoutFilter,
        setStyleFilter,
        setLayoutFilter,
        resetFilters,
      }),
    ),
  )

  const [open, setOpen] = useState(true)
  const [openGroups, setOpenGroups] = useState({ style: true, layout: true })

  const [interacted, setInteracted] = useState({
    filters: false,
    style: false,
    layout: false,
  })

  const reduceMotion = useReducedMotion()

  const transitionStyle = {
    transitionDuration: reduceMotion ? '0s' : `${DURATION.base}s`,
  }

  const collapseStyle = (expanded: boolean, key: keyof typeof interacted) => ({
    animationDuration:
      reduceMotion || !interacted[key]
        ? '0s'
        : `${expanded ? DURATION.base : DURATION.fast}s`,
    animationTimingFunction: `cubic-bezier(${(expanded ? EASE.out : EASE.in).join(',')})`,
  })

  const loading = facets.status === 'idle' || facets.status === 'loading'

  const groups = [
    {
      key: 'style' as const,
      title: '模板风格',
      all: '全部风格',
      icon: Palette,
      value: styleFilter,
      onChange: setStyleFilter,
    },
    {
      key: 'layout' as const,
      title: '排版布局',
      all: '全部布局',
      icon: Columns2,
      value: layoutFilter,
      onChange: setLayoutFilter,
    },
  ]

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setInteracted((current) => ({ ...current, filters: true }))
        setOpen(next)
      }}
      asChild
    >
      <aside
        aria-label='筛选模板'
        aria-busy={loading}
        className='self-start lg:sticky lg:top-6'
      >
        <div className='flex items-center justify-between gap-1 pb-2.5'>
          <h2 className='min-w-0 flex-1'>
            <CollapsibleTrigger asChild>
              <Button
                variant='ghost'
                type='button'
                aria-label={open ? '收起筛选模板' : '展开筛选模板'}
                className='flex min-h-9 w-full items-center gap-1.5 rounded-md px-1 text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring'
                style={transitionStyle}
              >
                <SlidersHorizontal aria-hidden className='size-3.5 shrink-0' />
                <span>筛选模板</span>
                <ChevronDown
                  aria-hidden
                  className={cn(
                    'ml-auto size-3.5 shrink-0 transition-transform',
                    !open && '-rotate-90',
                  )}
                  style={transitionStyle}
                />
              </Button>
            </CollapsibleTrigger>
          </h2>
          {(styleFilter || layoutFilter) && (
            <Button
              variant='ghost'
              size='xs'
              onClick={resetFilters}
              className='px-1 text-xs text-muted-foreground motion-reduce:transform-none'
              style={transitionStyle}
            >
              重置
            </Button>
          )}
        </div>
        <CollapsibleContent
          inert={!open}
          style={collapseStyle(open, 'filters')}
        >
          {facets.status === 'error' && (
            <div role='alert' className='px-3 py-2 text-xs text-destructive'>
              筛选选项加载失败
              <Button
                variant='ghost'
                size='xs'
                onClick={() => loadFacets(true)}
              >
                重试
              </Button>
            </div>
          )}
          <div className='grid gap-3 border-t border-border/60 py-3 lg:gap-5 lg:py-4'>
            {groups.map(({ key, title, all, icon: Icon, value, onChange }) => {
              const expanded = openGroups[key]

              const options =
                facets.status === 'ready'
                  ? facets.data[key === 'style' ? 'styles' : 'layouts']
                  : []

              return (
                <div key={key} className='min-w-0'>
                  <div className='grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 lg:hidden'>
                    <label
                      htmlFor={`template-filter-mobile-${key}`}
                      className='flex items-center gap-2 text-xs font-medium text-muted-foreground'
                    >
                      <Icon aria-hidden className='size-3.5 shrink-0' />
                      {title}
                    </label>
                    <Select
                      value={value ?? 'all'}
                      onValueChange={(next) =>
                        onChange(next === 'all' ? null : next)
                      }
                      disabled={facets.status !== 'ready'}
                    >
                      <SelectTrigger
                        id={`template-filter-mobile-${key}`}
                        className='w-full min-w-0'
                        style={transitionStyle}
                      >
                        <SelectValue className='min-w-0 flex-1 text-left'>
                          <span className='truncate'>{value ?? all}</span>
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent
                        position='popper'
                        align='start'
                        className='max-h-[min(18rem,var(--radix-select-content-available-height))] w-(--radix-select-trigger-width) max-w-[calc(100vw-2rem)] data-[state=open]:duration-(--ui-motion-base) data-[state=closed]:duration-(--ui-motion-fast)'
                        style={
                          reduceMotion ? { animationDuration: '0s' } : undefined
                        }
                      >
                        <SelectItem value='all' className='min-h-9'>
                          {all}
                        </SelectItem>
                        {options.map((option) => (
                          <SelectItem
                            key={option}
                            value={option}
                            className='min-h-9 whitespace-normal wrap-break-word [&>span:last-child]:min-w-0 [&>span:last-child]:flex-1'
                          >
                            <span className='min-w-0 whitespace-normal wrap-break-word'>
                              {option}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Collapsible
                    open={expanded}
                    onOpenChange={(next) => {
                      setInteracted((current) => ({ ...current, [key]: true }))
                      setOpenGroups((current) => ({ ...current, [key]: next }))
                    }}
                    className='hidden min-w-0 lg:block'
                  >
                    <h3>
                      <CollapsibleTrigger asChild>
                        <Button
                          id={`template-filter-${key}`}
                          variant='ghost'
                          type='button'
                          className='flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring'
                          style={transitionStyle}
                        >
                          <Icon aria-hidden className='size-3.5' />
                          <span>{title}</span>
                          <ChevronDown
                            aria-hidden
                            className={cn(
                              'ml-auto size-3.5 transition-transform',
                              !expanded && '-rotate-90',
                            )}
                            style={transitionStyle}
                          />
                        </Button>
                      </CollapsibleTrigger>
                    </h3>
                    <CollapsibleContent
                      inert={!expanded}
                      style={collapseStyle(expanded, key)}
                    >
                      <div
                        role='group'
                        aria-labelledby={`template-filter-${key}`}
                        className='flex flex-wrap gap-1 px-1 pt-1 pb-1 lg:flex-col'
                      >
                        {[null, ...options].map((option) => (
                          <Button
                            key={option ?? 'all'}
                            variant='ghost'
                            type='button'
                            aria-pressed={value === option}
                            onClick={() => onChange(option)}
                            className={cn(
                              'flex min-h-9 items-center justify-start rounded-md px-3 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              value === option
                                ? 'bg-muted font-medium text-foreground'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                            )}
                            style={transitionStyle}
                          >
                            {option ?? all}
                          </Button>
                        ))}
                        {loading && <TemplateFilterOptionsSkeleton />}
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </div>
              )
            })}
          </div>
        </CollapsibleContent>
      </aside>
    </Collapsible>
  )
}
