import { useState } from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import JobDetailContent from '../job-detail-content'
import useTrackerStore from '../../../store'

export default function JobDescription() {
  const job = useTrackerStore((state) => state.selectedJob)
  const [open, setOpen] = useState(false)
  const reduce = useReducedMotion()

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button
            variant='ghost'
            size='sm'
            className='h-6 px-1 text-xs'
            onClick={() => setOpen(true)}
          >
            查看 JD
          </Button>
        </DialogTrigger>
        <DialogContent
          style={{ animationDuration: `${reduce ? 0 : DURATION.base}s` }}
          className='flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-lg'
        >
          <DialogHeader className='shrink-0 pr-7'>
            <DialogTitle>岗位 JD</DialogTitle>
            <DialogDescription>
              {job?.jd_updated_at
                ? `最近更新于 ${new Date(job.jd_updated_at).toLocaleString()}。投递记录保留各次投递时的副本。`
                : job?.jd_text === undefined
                  ? '岗位原文和来源。'
                  : '可在编辑职位中补充 JD 原文和来源。'}
            </DialogDescription>
          </DialogHeader>
          <div className='scrollbar-thin-subtle -mx-1 min-h-0 space-y-4 overflow-y-auto px-1'>
            <JobDetailContent field='jd_text'>
              {(text) => (
                <p className='whitespace-pre-wrap break-words text-sm'>
                  {text || '尚未填写 JD 原文'}
                </p>
              )}
            </JobDetailContent>
            {job?.source && (
              <p className='text-xs text-muted-foreground'>
                来源：{job.source}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
