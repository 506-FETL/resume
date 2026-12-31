import { switchLayout } from '../template-switch-dialog/layout'
import { Spinner } from '@/components/ui/spinner'
import { PaperSkeleton } from '@/components/loading-skeleton'
import { galleryGrid, TemplateGridSkeleton } from './skeleton'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import type { TemplateCatalogItem } from '@/modules/template/contracts/source'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import {
  Check,
  LayoutGrid,
  FileText,
  RefreshCw,
  Palette,
  PanelsLeftRight,
} from 'lucide-react'
import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useEffect, useState } from 'react'
import AnimatedContent from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DURATION, EASE, staggerDelay } from '@/lib/motion'
import { toTemplateBinding } from '@/modules/template/domain/binding'
import { templateKey } from '@/modules/template/contracts/catalog-keys'
import { cn } from '@/lib/utils'
import { useTemplateIntersection } from '@/modules/template/flows/catalog/hooks/use-template-intersection'
import { useTemplatePreview } from '@/modules/template/flows/catalog/hooks/use-template-preview'
import useResumeStore from '@/modules/resume/store/form'
import { useTemplateCatalogEntry } from '../../hooks/templates/use-template-catalog-entry'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { fullCatalogQuery } from '@/modules/template/store'
import { facetsQuery, useCatalog } from '@/modules/template/store/catalog'
import type { CatalogQuery } from '@/modules/template/contracts/source'
import { sameTemplateBinding } from '../../template-switch/utils'

interface Selection {
  selected?: ResumeTemplateBinding
  select: (binding: ResumeTemplateBinding) => void
}

function TemplateCard({
  selected,
  select,
  binding,
  item,
  index,
  disabled,
}: Selection & {
  binding: ResumeTemplateBinding
  item?: TemplateCatalogItem | null
  index: number
  disabled: boolean
}) {
  const reduceMotion = useReducedMotion()
  const currentBinding = useResumeStore((state) => state.templateBinding)
  const current = sameTemplateBinding(binding, currentBinding)
  const active = sameTemplateBinding(binding, selected)
  const { ref, inRange } = useTemplateIntersection('160px', true)

  const preview = item?.previews.find(
    (preview) =>
      preview.templateVersion === binding.templateVersion &&
      preview.example.exampleId === item.defaultExample.exampleId &&
      preview.example.version === item.defaultExample.version,
  )

  const { url, status, retry } = useTemplatePreview(preview, inRange)
  const name = item?.name ?? '当前模板'

  const newer =
    currentBinding?.templateId === binding.templateId &&
    binding.templateVersion > currentBinding.templateVersion

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: reduceMotion ? 1 : 0, y: reduceMotion ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduceMotion ? 0 : DURATION.base,
        ease: EASE.out,
        delay: reduceMotion ? 0 : staggerDelay(Math.min(index, 4), 0.015),
      }}
      className='min-w-0 max-[560px]:w-[92px] max-[560px]:shrink-0'
    >
      <button
        type='button'
        aria-label={`预览${name}${newer ? '新版' : ''}`}
        aria-pressed={active}
        disabled={disabled}
        onClick={(event) => {
          select(binding)

          event.currentTarget.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
            behavior: reduceMotion ? 'instant' : 'smooth',
          })
        }}
        className={cn(
          'group relative block w-full scroll-m-3 cursor-pointer overflow-hidden rounded-xl border bg-background text-left outline-none motion-safe:transition-[border-color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-default',
          active
            ? 'border-amber-400 ring-1 ring-amber-400'
            : 'hover:border-foreground/30 hover:shadow-sm',
        )}
      >
        <div
          className={cn(
            'relative overflow-hidden p-1 md:p-2.5',
            active ? 'bg-amber-400/15' : 'bg-muted/65',
          )}
        >
          <div className='max-[560px]:h-[72px] min-[560px]:aspect-[210/297] overflow-hidden rounded-sm bg-white text-neutral-600 shadow-sm ring-1 ring-black/5'>
            {url ? (
              <motion.img
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{
                  duration: reduceMotion ? 0 : DURATION.base,
                  ease: EASE.out,
                }}
                src={url}
                alt={`${name}示例缩略图`}
                width={preview?.asset.width}
                height={preview?.asset.height}
                className='h-full w-full object-cover object-top'
              />
            ) : status === 'loading' || status === 'idle' ? (
              <PaperSkeleton label='正在加载模板缩略图' compact />
            ) : (
              <div className='flex h-full flex-col items-center justify-center gap-2 px-3 text-center text-xs text-muted-foreground'>
                <FileText aria-hidden className='size-6' />
                <span className='max-[560px]:hidden'>查看真实内容预览</span>
              </div>
            )}
          </div>
          {active && (
            <span
              aria-hidden
              className='absolute right-1.5 top-1.5 max-[560px]:size-4 grid size-5 place-items-center rounded-full bg-amber-300 text-neutral-950 shadow-sm ring-2 ring-background'
            >
              <Check className='size-3.5' strokeWidth={2.5} />
            </span>
          )}
        </div>
        <div className='px-1.5 py-1 max-[560px]:text-center md:px-2.5 md:py-2'>
          <p className='truncate text-[11px] font-medium leading-5 md:text-[13px] md:font-semibold'>
            {name}
          </p>
          <p className='mt-0.5 truncate max-[560px]:hidden text-[11px] leading-4 text-muted-foreground'>
            {current ? '当前使用' : newer ? '新版' : item?.category.style}
            {item && ` · ${item.category.layout}`}
            {current && item && item.currentVersion !== binding.templateVersion
              ? ` · v${binding.templateVersion}`
              : ''}
          </p>
        </div>
      </button>
      {status === 'error' && (
        <button
          type='button'
          className='mt-1 text-xs text-muted-foreground underline'
          onClick={retry}
        >
          重试缩略图
        </button>
      )}
    </motion.div>
  )
}

export default function TemplateSwitchGallery(selection: Selection) {
  const [query, setQuery] = useState<CatalogQuery>({})
  const state = useCatalog(fullCatalogQuery(query))

  const {
    data: facets,
    isError,
    refetch,
  } = useQuery(facetsQuery, workspaceQueryClient)

  const showRefreshing = useDelayedBusy(state.refreshing)
  const currentBinding = useResumeStore((state) => state.templateBinding)
  const current = useTemplateCatalogEntry(currentBinding?.templateId)
  const { loadMore, loadMoreError, nextOffset } = state
  const { ref, inRange } = useTemplateIntersection('160px', false, nextOffset)

  const { loadingMore, items } = state

  useEffect(() => {
    if (inRange && nextOffset !== null && !loadingMore && !loadMoreError)
      loadMore()
  }, [inRange, nextOffset, loadingMore, loadMoreError, loadMore])

  const currentMatches =
    (!query.style && !query.layout) ||
    (!!current.item &&
      (!query.style || current.item.category.style === query.style) &&
      (!query.layout || current.item.category.layout === query.layout))

  const entries = items.map((item) => ({
    item,
    binding: toTemplateBinding({
      templateId: item.templateId,
      templateVersion: item.currentVersion,
    }),
  }))

  if (currentBinding && currentMatches) {
    const duplicate = entries.findIndex((entry) =>
      sameTemplateBinding(entry.binding, currentBinding),
    )

    if (duplicate !== -1) entries.splice(duplicate, 1)
  }

  return (
    <div
      className='flex min-h-0 min-w-0 flex-col min-[560px]:flex-1'
      data-testid='template-switch-gallery'
    >
      <div className={switchLayout.filters}>
        <h3 className='mr-auto hidden items-center gap-2 text-sm font-semibold lg:flex'>
          <LayoutGrid className='size-4 text-muted-foreground' aria-hidden />
          模板库
        </h3>
        {isError && !facets ? (
          <Button size='sm' variant='outline' onClick={() => refetch()}>
            重新加载筛选选项
          </Button>
        ) : (
          <>
            <Select
              value={query.style || 'all'}
              onValueChange={(value) =>
                setQuery({
                  ...query,
                  style: value === 'all' ? null : value,
                })
              }
            >
              <SelectTrigger
                className='min-w-0 flex-1 cursor-pointer justify-start rounded-lg shadow-none max-md:text-xs max-md:px-2 lg:w-32 lg:flex-none [&>svg:last-child]:ml-auto'
                aria-label='模板风格'
              >
                <Palette className='text-muted-foreground' aria-hidden />
                <SelectValue placeholder='全部风格' />
              </SelectTrigger>
              <SelectContent className='[&_[role=option]]:cursor-pointer'>
                <SelectItem value='all'>全部风格</SelectItem>
                {facets?.styles.map((style) => (
                  <SelectItem key={style} value={style}>
                    {style}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={query.layout || 'all'}
              onValueChange={(value) =>
                setQuery({
                  ...query,
                  layout: value === 'all' ? null : value,
                })
              }
            >
              <SelectTrigger
                className='min-w-0 flex-1 cursor-pointer justify-start rounded-lg shadow-none max-md:text-xs max-md:px-2 lg:w-32 lg:flex-none [&>svg:last-child]:ml-auto'
                aria-label='模板排版'
              >
                <PanelsLeftRight
                  className='text-muted-foreground'
                  aria-hidden
                />
                <SelectValue placeholder='全部排版' />
              </SelectTrigger>
              <SelectContent className='[&_[role=option]]:cursor-pointer'>
                <SelectItem value='all'>全部排版</SelectItem>
                {facets?.layouts.map((layout) => (
                  <SelectItem key={layout} value={layout}>
                    {layout}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )}
      </div>
      <div className={switchLayout.items} data-testid='template-switch-list'>
        <div role='status' className='sr-only'>
          {state.refreshing ? '正在更新模板列表' : ''}
        </div>
        {showRefreshing && (
          <p
            aria-hidden
            className='shrink-0 text-xs text-muted-foreground md:mb-3'
          >
            正在更新模板列表…
          </p>
        )}
        {!state.ready && !state.error && <TemplateGridSkeleton />}
        {state.error && (
          <div role='alert' className='shrink-0 text-sm md:mb-3'>
            <p>模板列表加载失败，请重试。</p>
            <Button
              variant='outline'
              size='sm'
              className='mt-2'
              onClick={() => state.retry()}
            >
              <RefreshCw className='size-3' />
              重试列表
            </Button>
          </div>
        )}
        <AnimatedContent
          className='max-[560px]:shrink-0'
          animationKey={JSON.stringify([query.style, query.layout])}
        >
          <div className={galleryGrid}>
            {state.ready && currentBinding && currentMatches && (
              <TemplateCard
                key={templateKey(currentBinding)}
                {...selection}
                binding={currentBinding}
                item={current.item}
                index={0}
                disabled={false}
              />
            )}
            {entries.map(({ binding, item }, index) => (
              <TemplateCard
                key={templateKey(binding)}
                {...selection}
                binding={binding}
                item={item}
                index={index + 1}
                disabled={state.refreshing || !!state.error}
              />
            ))}
          </div>
        </AnimatedContent>
        {!entries.length &&
          !currentMatches &&
          state.ready &&
          !state.refreshing && (
            <p className='w-full shrink-0 py-10 text-center text-sm text-muted-foreground'>
              没有符合条件的模板
            </p>
          )}
        <div ref={ref} className='flex shrink-0 justify-center md:pt-4'>
          {state.nextOffset !== null && (
            <Button
              variant='ghost'
              size='sm'
              disabled={state.loadingMore || state.refreshing}
              onClick={() => state.loadMore()}
            >
              {state.loadingMore && (
                <Spinner className='size-4' aria-label='正在加载更多模板' />
              )}
              {state.loadMoreError ? '加载失败，点击重试' : '加载更多模板'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
