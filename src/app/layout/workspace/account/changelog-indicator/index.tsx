import { Badge } from '@/components/ui/badge'
import { useChangelogStatus } from '@/app/updates/use-changelog-status'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'

export function ChangelogIndicator({ className }: { className?: string }) {
  const { hasUnread } = useChangelogStatus()
  const reduceMotion = useReducedMotion()

  return (
    <Badge
      asChild
      className={cn(
        'pointer-events-none size-2 border-0 bg-destructive p-0',
        className,
      )}
    >
      <span
        data-unread={hasUnread}
        aria-hidden={!hasUnread}
        className={cn(
          !hasUnread && 'opacity-0',
          !reduceMotion &&
            'transition-[opacity,scale] ease-(--ui-motion-enter-ease) data-[unread=true]:duration-(--ui-motion-base) data-[unread=false]:duration-(--ui-motion-fast) data-[unread=false]:scale-95',
        )}
      >
        <span className='sr-only'>有未读更新</span>
      </span>
    </Badge>
  )
}
