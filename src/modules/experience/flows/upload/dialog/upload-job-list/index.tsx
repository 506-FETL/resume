import { Button } from '@/components/ui/button'
import { formatBytes } from '@/components/ui/file-upload/utils'
import SourceIcon from '@/modules/experience/ui/source-icon'
import { fileMark } from '@/modules/experience/ui/source-icon/file-mark'
import { Check, X } from 'lucide-react'
import type { UploadJob } from '../../queue'

export function UploadJobList({
  jobs,
  saving,
  remove,
}: {
  jobs: UploadJob[]
  saving: boolean
  remove: (id: string) => void
}) {
  return (
    <div
      className='divide-y divide-border/60 not-empty:mt-1'
      aria-live='polite'
    >
      {jobs.map((job, index) => (
        <div
          key={job.id}
          className='motion-safe:animate-in fill-mode-backwards fade-in-0 slide-in-from-bottom-2 duration-(--ui-motion-base) ease-(--ui-motion-enter-ease) flex items-center gap-2 py-2'
          style={{ animationDelay: `${Math.min(index, 5) * 0.03}s` }}
        >
          <div className='flex w-10 shrink-0 justify-center'>
            {job.status === 'done' ? (
              <Check className='size-5 text-emerald-600' />
            ) : (
              <SourceIcon
                {...fileMark({
                  kind: job.tab === 'paste' ? 'paste' : 'file',
                  name: job.name,
                })}
              />
            )}
          </div>
          <div className='min-w-0 flex-1'>
            <p className='wrap-anywhere text-sm font-medium'>{job.name}</p>
            <p
              className={
                job.status === 'error'
                  ? 'text-xs text-destructive'
                  : 'text-xs text-muted-foreground'
              }
            >
              {
                {
                  queued: job.file ? formatBytes(job.file.size) : '待保存',
                  uploading: '正在保存资料',
                  done: '已保存',
                  error: job.error,
                }[job.status]
              }
            </p>
          </div>
          {!saving && job.status !== 'done' && (
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={`移除${job.name}`}
              onClick={() => remove(job.id)}
            >
              <X />
            </Button>
          )}
        </div>
      ))}
    </div>
  )
}
