import { ArrowUpRight, FileText, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { JobSubmission } from '@/features/tracker/submission-types'
import useTrackerStore from '../../../../store'

interface Props {
  jobId: string
  primary: JobSubmission | null
  legacy: JobSubmission[]
  onView?: () => void
  onPreview: (record: JobSubmission) => void
}

export function CompactSubmission({
  jobId,
  primary,
  legacy,
  onView,
  onPreview,
}: Props) {
  const materials = (primary ? [primary] : legacy).filter(
    (record) => record.material_kind !== 'pending',
  )

  return (
    <section className='space-y-4'>
      <header className='flex items-center justify-between gap-2'>
        <h3 className='text-[17px] font-semibold'>投递原件</h3>
        {materials.length > 0 && (
          <LockKeyhole aria-hidden className='size-4 text-muted-foreground' />
        )}
      </header>
      {materials.map((record) => (
        <Button
          key={record.id}
          variant='ghost'
          className='h-auto w-full min-w-0 justify-start gap-3 rounded-lg px-0 py-2 text-left whitespace-normal'
          onClick={() => onPreview(record)}
        >
          <span className='grid size-10 shrink-0 place-items-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400'>
            <FileText className='size-[19px]' aria-hidden />
          </span>
          <span className='min-w-0 flex-1 space-y-1'>
            <span className='block wrap-anywhere'>
              {record.material_kind === 'platform'
                ? '平台简历 · 固定版本'
                : record.file_name}
            </span>
            <span className='block text-[13px] font-normal text-muted-foreground'>
              {record.submitted_on
                ? `${record.submitted_on} 投递`
                : '投递日期未知'}
            </span>
            <span className='sr-only'>
              {record.material_kind === 'platform'
                ? '查看固定版本'
                : record.file_mime === 'application/pdf'
                  ? '预览 PDF'
                  : '下载 DOCX'}
            </span>
          </span>
          <ArrowUpRight
            className='size-4 shrink-0 text-indigo-600 dark:text-indigo-400'
            aria-hidden
          />
        </Button>
      ))}
      {!materials.length && (
        <p className='text-sm text-muted-foreground'>
          {primary
            ? '这次投递未留存原件'
            : legacy.length
              ? '历史投递未留存原件'
              : '尚未记录投递'}
        </p>
      )}
      <Button
        className='h-6 px-0 text-indigo-600 dark:text-indigo-400'
        size='sm'
        variant='link'
        onClick={
          primary || legacy.length
            ? onView
            : () => useTrackerStore.getState().requestSubmission(jobId)
        }
      >
        {primary || legacy.length ? '查看投递详情' : '记录投递'}
      </Button>
    </section>
  )
}
