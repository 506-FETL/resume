import type { ConversationSearchStatus } from '../../types'
import { SearchX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

interface SearchEmptyProps {
  status: ConversationSearchStatus
  onRetry: () => void
}

export default function ConversationSearchEmpty({
  status,
  onRetry,
}: SearchEmptyProps) {
  if (status === 'idle' || status === 'ready') return null

  if (status === 'loading') {
    return (
      <div className='flex flex-col gap-2 p-3'>
        {['search-skeleton-1', 'search-skeleton-2', 'search-skeleton-3'].map(
          (key) => (
            <Skeleton key={key} className='h-16 rounded-xl' />
          ),
        )}
      </div>
    )
  }

  return (
    <div className='flex flex-col items-center gap-3 px-6 py-10 text-center text-sm'>
      <div className='flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground'>
        <SearchX />
      </div>
      <p className='text-sm font-medium'>
        {status === 'empty' ? '没有匹配的历史记录' : '搜索历史失败'}
      </p>
      {status === 'error' && (
        <Button size='sm' variant='outline' onClick={onRetry}>
          重新搜索
        </Button>
      )}
    </div>
  )
}
