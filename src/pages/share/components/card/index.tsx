import { ChevronDown, Clock3, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from '@/components/ui/collapsible'
import { SHARE_STATUS_META } from '@/modules/share/flows/const'
import { deriveShareStatus } from '@/modules/share/domain/status'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { SHARE_PURPOSE_LABELS } from '@/modules/share/domain/purpose'
import { cn } from '@/lib/utils'
import { formatRelativeTime, formatDateTime } from '@/utils/date'
import useShareStore from '@/modules/share/flows/store'
import { linkName } from '../../utils'
import type { Share } from '../../types'
import CardActions from '../card-actions'
import Envelope from './envelope'
import LinkSettings from './link-settings'

interface LinkProps {
  share: Share
  current: boolean
  open: boolean
  split: boolean
  onOpenChange: (open: boolean) => void
}

export default function LinkCard({
  share,
  current,
  open,
  split,
  onOpenChange,
}: LinkProps) {
  const reduced = useReducedMotion()

  const busy = useShareStore((state) =>
    state.pendingShareIds.includes(share.id),
  )

  const status = SHARE_STATUS_META[deriveShareStatus(share, Date.now())]
  const title = share.display_name || '未命名简历'
  const name = linkName(share)
  const purpose = share.purpose && SHARE_PURPOSE_LABELS[share.purpose]
  const last = share.last_viewed_at

  return (
    <article
      aria-label={title + ' · ' + name}
      aria-busy={busy}
      className='@container/links'
    >
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <div className='flex items-center justify-between gap-1 py-5 @min-[440px]/links:gap-3'>
          <CollapsibleTrigger asChild>
            <Button
              type='button'
              data-share-row={share.id}
              aria-current={current && split ? 'true' : undefined}
              variant='ghost'
              className='group/row h-auto min-w-0 flex-1 justify-start gap-2 rounded-md border-0 bg-transparent p-0 text-left font-normal whitespace-normal hover:bg-transparent focus-visible:ring-inset aria-expanded:bg-transparent dark:hover:bg-transparent dark:aria-expanded:bg-transparent @min-[440px]/links:gap-3'
            >
              <Envelope open={open} selected={current && split} />
              <span className='flex min-w-0 flex-1 flex-col gap-1'>
                <span className='flex items-center gap-1.5'>
                  <span
                    className={cn(
                      'min-w-0 text-base leading-6 font-semibold text-balance wrap-anywhere @min-[440px]/links:text-[17px]',
                      !open && 'line-clamp-2',
                    )}
                  >
                    {name}
                  </span>
                  <ChevronDown
                    style={reduced ? { transition: 'none' } : undefined}
                    className='size-3.5 text-muted-foreground @max-[335px]/links:hidden transition-transform duration-(--ui-motion-base) ease-(--ui-motion-enter-ease) group-hover/row:text-foreground group-aria-expanded/row:rotate-180'
                  />
                  <span
                    className={cn(
                      'ml-1 inline-flex shrink-0 items-center gap-1.5 text-xs',
                      status.textClassName,
                    )}
                  >
                    <span className='size-1.5 rounded-full bg-current' />
                    {status.label}
                  </span>
                </span>
                <span className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-5 text-muted-foreground @min-[440px]/links:text-[13px]'>
                  <span
                    className={cn(
                      'min-w-0 wrap-anywhere',
                      !open && 'line-clamp-2',
                    )}
                  >
                    {title}
                    {purpose && purpose !== name && (
                      <span className='whitespace-nowrap'>
                        <span
                          className='mx-1.5 text-muted-foreground/60'
                          aria-hidden
                        >
                          ·
                        </span>
                        {purpose}
                      </span>
                    )}
                  </span>
                  <span className='inline-flex items-center gap-1.5 tabular-nums'>
                    <Eye className='size-3.5' />
                    {share.view_count
                      ? share.view_count.toLocaleString() + ' 次访问'
                      : '暂无访问'}
                  </span>
                  {last && !open && (
                    <time
                      className='inline-flex items-center gap-1.5 @max-[520px]/links:hidden'
                      dateTime={last}
                      title={formatDateTime(last)}
                    >
                      <Clock3 className='size-3.5' />
                      <span className='sr-only'>最近访问</span>
                      {formatRelativeTime(last)}
                    </time>
                  )}
                </span>
              </span>
            </Button>
          </CollapsibleTrigger>
          <CardActions share={share} open={open} />
        </div>
        <CollapsibleContent
          inert={!open}
          style={reduced ? { animation: 'none' } : undefined}
        >
          <LinkSettings share={share} busy={busy} />
        </CollapsibleContent>
      </Collapsible>
    </article>
  )
}
