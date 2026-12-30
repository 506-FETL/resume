import { ArrowUpRight, ChevronRight, FileText, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { JobSubmission } from '@/modules/tracker/contracts/submissions'

interface Props {
  onSubmit: () => void
  primary: JobSubmission | null
  legacy: JobSubmission[]
  onView?: () => void
  onPreview: (record: JobSubmission) => void
}

export function CompactSubmission({
  onSubmit,
  primary,
  legacy,
  onView,
  onPreview,
}: Props) {
  const materials = (primary ? [primary] : legacy).filter(
    (record) => record.material_kind !== 'pending',
  )

  return (
    <section className='flex min-w-0 flex-col gap-3'>
      <header className='flex items-center justify-between gap-2'>
        <h3 className='text-[15px] leading-6 font-semibold'>投递原件</h3>
        {materials.length > 0 && (
          <LockKeyhole aria-hidden className='size-4 text-muted-foreground' />
        )}
      </header>
      {materials.map((record) => (
        <Button
          key={record.id}
          variant='ghost'
          className='h-auto w-full min-w-0 justify-start gap-2 rounded-lg p-0 text-left text-[13px] whitespace-normal'
          onClick={() => onPreview(record)}
        >
          <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground'>
            <FileText className='size-4' aria-hidden />
          </span>
          <span className='min-w-0 flex-1 space-y-1'>
            <span className='block wrap-anywhere'>
              {record.material_kind === 'platform'
                ? '平台简历 · 固定版本'
                : record.file_name}
            </span>
            <span className='block text-xs font-normal text-muted-foreground'>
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
            className='size-3.5 shrink-0 text-muted-foreground'
            aria-hidden
          />
        </Button>
      ))}
      {!materials.length && (
        <p className='text-[13px] leading-[19px] text-muted-foreground'>
          {primary
            ? '本次投递未留存原件'
            : legacy.length
              ? '历史投递未留存原件'
              : '尚未记录投递'}
        </p>
      )}
      <Button
        className='h-5 w-fit gap-1 border-0 px-0 text-[13px] text-foreground [@media(pointer:coarse)]:min-h-11'
        size='sm'
        variant='link'
        onClick={primary || legacy.length ? onView : onSubmit}
      >
        {primary || legacy.length ? '查看投递详情' : '记录投递'}
        <ChevronRight aria-hidden className='size-3' />
      </Button>
    </section>
  )
}
