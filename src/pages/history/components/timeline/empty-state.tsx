import type { HistoryCurrentResume } from '../../types'
import { History } from 'lucide-react'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'

interface TimelineEmptyStateProps {
  currentResume: HistoryCurrentResume | null
}

export default function TimelineEmptyState({
  currentResume,
}: TimelineEmptyStateProps) {
  return (
    <Empty className='min-h-44 px-3 py-6'>
      <EmptyHeader>
        <EmptyMedia variant='icon'>
          <History />
        </EmptyMedia>
        <EmptyTitle className='text-sm'>还没有保存版本</EmptyTitle>
        <EmptyDescription>
          {currentResume
            ? '保存后，可以对比改动或恢复到这个版本。'
            : '先选择一份云端简历，再保存版本。'}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
