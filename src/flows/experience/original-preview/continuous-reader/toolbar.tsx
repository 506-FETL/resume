import { useState } from 'react'
import { Minus, Plus, Proportions } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'

interface Tools {
  count: number
  page: number
  zoom: number
  fit: number
  onZoom: (zoom: number | 'fit') => void
  onJump: (page: number) => void
}

export function ReaderToolbar({
  count,
  page,
  zoom,
  fit,
  onZoom,
  onJump,
}: Tools) {
  const [draft, setDraft] = useState<string>()

  const submit = () => {
    const next = Number(draft)

    if (Number.isInteger(next) && next >= 1 && next <= count && next !== page)
      onJump(next)

    setDraft(undefined)
  }

  return (
    <div
      role='group'
      aria-label='阅读工具'
      className='flex min-h-11 shrink-0 items-center justify-between gap-1 border-b bg-background px-2 text-sm tabular-nums sm:px-4'
    >
      {count ? (
        <div className='flex items-center gap-1.5 text-muted-foreground'>
          <Input
            aria-label='当前页'
            inputMode='numeric'
            disabled={count === 1}
            value={draft ?? page}
            className='h-7 w-10 rounded-md bg-muted/40 px-1 text-center text-sm text-foreground shadow-none disabled:opacity-100'
            onFocus={(event) => event.target.select()}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={submit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
              if (event.key === 'Escape') {
                setDraft(undefined)
                event.currentTarget.select()
              }
            }}
          />
          <span>/ {count}</span>
        </div>
      ) : (
        <Skeleton className='h-6 w-16' />
      )}
      <div className='flex items-center gap-0.5'>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='缩小文档'
          disabled={!count || zoom <= 0.25}
          onClick={() => onZoom(Math.max(0.25, zoom - 0.25))}
        >
          <Minus />
        </Button>
        <output className='w-12 text-center text-[13px]'>
          {Math.round(zoom * 100)}%
        </output>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='放大文档'
          disabled={!count || zoom >= 3}
          onClick={() => onZoom(Math.min(3, zoom + 0.25))}
        >
          <Plus />
        </Button>
        <span className='mx-1 h-4 w-px bg-border sm:mx-2' aria-hidden />
        <Button
          variant='ghost'
          size='sm'
          title='适应宽度'
          aria-label='适应宽度'
          className='px-2'
          disabled={!count || zoom === fit}
          onClick={() => onZoom('fit')}
        >
          <Proportions />
          <span className='hidden sm:inline'>适应宽度</span>
        </Button>
      </div>
    </div>
  )
}
