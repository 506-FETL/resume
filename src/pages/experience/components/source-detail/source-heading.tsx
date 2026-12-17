import { ChevronDown } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { formatBytes } from '@/components/ui/file-upload/utils'
import { Skeleton } from '@/components/ui/skeleton'
import SourceIcon from '@/features/experience-sources/source-icon'
import { fileMark } from '@/features/experience-sources/source-icon/file-mark'
import {
  formatSourceDate,
  STATUS_LABEL,
} from '@/features/experience-sources/utils'
import type {
  ExperienceSource,
  ExperienceSourceVersion,
} from '@/lib/experience-sources/types'

export function SourceHeading({
  source,
  version,
}: {
  source?: ExperienceSource
  version?: ExperienceSourceVersion
}) {
  if (!source) return <Skeleton className='mr-auto h-6 w-1/2' />

  const current = version && version.id === source.currentVersionId

  const mark = fileMark(
    version?.fileName ? { name: version.fileName, kind: 'file' } : source,
  )

  const size = version?.fileName
    ? version.fileSize !== null
      ? formatBytes(version.fileSize)
      : null
    : version
      ? `${version.textLength} 字符`
      : null

  return (
    <div className='mr-auto flex min-w-0 items-center gap-2'>
      <div className='hidden @min-[520px]/workspace:block'>
        <SourceIcon {...mark} />
      </div>
      <div className='min-w-0'>
        <h1 className='flex min-w-0'>
          <Popover>
            <PopoverTrigger
              className='flex max-w-full items-center gap-1 rounded-sm text-left text-base font-semibold focus-visible:ring-2 focus-visible:ring-ring outline-none sm:text-lg'
              title='资料信息'
            >
              <span className='truncate'>{source.name}</span>
              <ChevronDown className='size-4 shrink-0 text-muted-foreground' />
            </PopoverTrigger>
            <PopoverContent
              align='start'
              sideOffset={24}
              className='w-80 max-w-[calc(100vw-2rem)] gap-3 text-sm max-h-[var(--radix-popover-content-available-height)] overflow-auto'
              aria-label='资料信息'
            >
              <p className='wrap-anywhere font-medium'>{source.name}</p>
              <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 border-t pt-3 [&_dt]:text-muted-foreground [&_dd]:wrap-anywhere'>
                {version?.fileName && version.fileName !== source.name && (
                  <>
                    <dt>原件</dt>
                    <dd>{version.fileName}</dd>
                  </>
                )}
                {version && (
                  <>
                    <dt>版本</dt>
                    <dd>{current ? '当前版本' : '历史版本'}</dd>
                    <dt>保存时间</dt>
                    <dd>
                      {new Date(version.createdAt).toLocaleString('zh-CN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </dd>
                  </>
                )}
                {size && (
                  <>
                    <dt>{version?.fileName ? '大小' : '长度'}</dt>
                    <dd>{size}</dd>
                  </>
                )}
                <dt>状态</dt>
                <dd>{STATUS_LABEL[source.status]}</dd>
              </dl>
            </PopoverContent>
          </Popover>
        </h1>
        <p className='truncate text-xs text-muted-foreground'>
          {version && !current
            ? '历史版本 · ' + formatSourceDate(version.createdAt)
            : formatSourceDate(source.updatedAt) + ' 更新'}
          {size && (
            <span className='hidden @min-[520px]/workspace:inline'>
              {' '}
              · {size}
            </span>
          )}
        </p>
      </div>
    </div>
  )
}
