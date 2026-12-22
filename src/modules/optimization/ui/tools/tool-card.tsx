import type { ToolVisualDefinition } from './config'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'

interface ToolCardProps {
  onOpen: (element: HTMLButtonElement) => void
  tool: ToolVisualDefinition
  detail?: string
  pending?: number
}

export function ToolCard({ onOpen, tool, detail, pending }: ToolCardProps) {
  const reduced = useReducedMotion()

  return (
    <Button
      aria-haspopup='dialog'
      variant='ghost'
      className='h-auto min-w-0 flex-col gap-1 px-0 py-1.5 text-xs @[36rem]:h-9 @[36rem]:flex-row @[36rem]:gap-2 @[36rem]:px-2 @[36rem]:text-[13px] text-foreground/85 hover:text-foreground @[38rem]:px-3'
      style={reduced ? { transitionDuration: '0s' } : undefined}
      aria-label={detail ? tool.title + '，' + detail : tool.title}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <tool.icon aria-hidden strokeWidth={1.65} className='size-4' />
      <span className='hidden font-medium @[27rem]:inline'>{tool.title}</span>
      <span className='font-medium @[27rem]:hidden'>{tool.shortTitle}</span>
      {pending !== undefined && pending > 0 && (
        <Badge
          aria-hidden
          variant='secondary'
          className='hidden min-w-5 px-1.5 tabular-nums @[36rem]:inline-flex'
        >
          {pending}
        </Badge>
      )}
    </Button>
  )
}
