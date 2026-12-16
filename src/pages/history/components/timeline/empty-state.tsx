import { Button } from '@/components/ui/button'

export default function TimelineEmptyState({
  onReset,
}: {
  onReset: () => void
}) {
  return (
    <div
      role='status'
      className='history-no-match flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-1 self-center text-sm text-muted-foreground'
    >
      没有符合条件的版本
      <Button variant='link' size='sm' onClick={onReset}>
        清除筛选
      </Button>
    </div>
  )
}
