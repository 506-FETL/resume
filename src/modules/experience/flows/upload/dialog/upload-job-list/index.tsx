import { Button } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { formatBytes } from '@/components/ui/file-upload/utils'
import SourceIcon from '@/modules/experience/ui/source-icon'
import { fileMark } from '@/modules/experience/ui/source-icon/file-mark'
import { Check, X } from 'lucide-react'
import { motion } from 'motion/react'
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
  const reduced = useReducedMotion()

  return (
    <div
      className='divide-y divide-border/60 not-empty:mt-1'
      aria-live='polite'
    >
      {jobs.map((job, index) => (
        <motion.div
          key={job.operationId}
          initial={{ opacity: 0, y: reduced ? 0 : 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduced ? 0 : DURATION.base,
            ease: EASE.out,
            delay: reduced ? 0 : Math.min(index, 5) * 0.03,
          }}
          className='flex items-center gap-2 py-2'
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
          {job.preparing && (
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={`停止保存${job.name}`}
              onClick={() => job.preparing?.abort()}
            >
              <X />
            </Button>
          )}
          {!saving && job.status !== 'done' && (
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={`移除${job.name}`}
              onClick={() => remove(job.operationId)}
            >
              <X />
            </Button>
          )}
        </motion.div>
      ))}
    </div>
  )
}
