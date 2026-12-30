import dayjs from 'dayjs'
import { ArrowUpRight, ChevronRight, Globe, Pencil } from 'lucide-react'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { DetailColumns } from '../detail-columns'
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

export function JobDescriptionPanel({
  job,
  onEdit,
  onViewSubmission,
}: {
  job: JobApplication
  onEdit: () => void
  onViewSubmission: () => void
}) {
  const source = useTrackerStore((state) => state.selectedJob?.source)
  const updatedAt = useTrackerStore((state) => state.selectedJob?.jd_updated_at)

  const facts = [
    ['公司', job.company],
    ['招聘批次', job.recruitment_batch],
    ['工作地点', job.location],
    ['薪资待遇', job.salary],
  ]

  return (
    <DetailColumns
      aside={
        <>
          <section className='space-y-3'>
            <h3 className='text-[15px] leading-6 font-semibold'>职位信息</h3>
            <dl className='space-y-3 text-[13px]'>
              {facts.map(
                ([label, value]) =>
                  value && (
                    <div
                      key={label}
                      className='flex items-start justify-between gap-3'
                    >
                      <dt className='shrink-0 text-muted-foreground'>
                        {label}
                      </dt>
                      <dd className='text-right font-medium wrap-anywhere'>
                        {value}
                      </dd>
                    </div>
                  ),
              )}
            </dl>
          </section>
          {(source || job.job_url || updatedAt || job.has_submission) && (
            <section className='space-y-3 text-[13px]'>
              <h3 className='text-[15px] leading-6 font-semibold'>职位来源</h3>
              {job.job_url ? (
                <a
                  href={job.job_url}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='flex items-center gap-2 font-medium text-foreground hover:underline'
                >
                  <Globe className='size-4 shrink-0' />
                  <span className='min-w-0 flex-1 wrap-anywhere'>
                    {source || '打开职位链接'}
                  </span>
                  <ArrowUpRight className='size-4 shrink-0' />
                </a>
              ) : source ? (
                <p className='wrap-anywhere'>{source}</p>
              ) : null}
              {updatedAt && (
                <p className='text-muted-foreground'>
                  {dayjs(updatedAt).format('YYYY 年 M 月 D 日')} 更新
                </p>
              )}
              {job.has_submission && (
                <Button
                  variant='link'
                  size='sm'
                  className='px-0 text-[13px] text-foreground'
                  onClick={onViewSubmission}
                >
                  查看投递时的描述
                  <ChevronRight aria-hidden />
                </Button>
              )}
            </section>
          )}
        </>
      }
    >
      <section className='space-y-5'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='text-base font-semibold'>职位描述</h3>
          <Button
            variant='ghost'
            size='sm'
            className='gap-1.5 px-0.5 text-[13px]'
            data-tracker-edit='description'
            onClick={onEdit}
          >
            <Pencil aria-hidden />
            编辑描述
          </Button>
        </div>
        <JobDetailContent field='jd_text'>
          {(text) =>
            text ? (
              <p className='text-sm leading-7 whitespace-pre-wrap wrap-anywhere'>
                {text}
              </p>
            ) : (
              <p className='text-sm text-muted-foreground'>尚未填写职位描述</p>
            )
          }
        </JobDetailContent>
      </section>
    </DetailColumns>
  )
}
