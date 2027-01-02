import type { AiConnection } from '@/modules/model/contracts/connections'
import { cn } from '@/lib/utils'
import { ProviderIcon } from '../provider-icon'

export function ConnectionLabel({
  connection,
  className,
}: {
  connection: AiConnection
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 max-w-60 items-center gap-2 px-2 py-1 text-xs',
        className,
      )}
    >
      <ProviderIcon baseUrl={connection.base_url} className='size-4' />
      <span className='truncate font-medium'>{connection.name}</span>
      <span className='min-w-0 truncate text-muted-foreground'>
        {connection.model}
      </span>
    </div>
  )
}
