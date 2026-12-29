import { useManagement } from '../../hooks/use-management'
import { Link2, Plus, SearchX } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { useShareFilterActions } from '../../hooks/use-share-filter-actions'
import useShareStore from '@/modules/share/store'
import { CreateShareDialog } from '../create-dialog/deferred'

interface EmptyStateProps {
  filtered: boolean
}

export default function EmptyState({ filtered }: EmptyStateProps) {
  const { resetFilters } = useShareFilterActions()

  const { pageStats, statsError } = useManagement()
  const hasResumes = statsError ? undefined : pageStats?.hasResumes

  const open = useShareStore((state) => state.setCreateDialogOpen)

  return (
    <Empty className='min-h-80 px-4 sm:min-h-96'>
      <EmptyHeader>
        <EmptyMedia variant='icon'>
          {filtered ? <SearchX /> : <Link2 />}
        </EmptyMedia>
        <EmptyTitle>
          {filtered
            ? '没有匹配的分享链接'
            : hasResumes === false
              ? '分享需要云端简历'
              : '还没有分享链接'}
        </EmptyTitle>
        {!filtered && hasResumes === false && (
          <EmptyDescription>
            在“我的简历”中创建或同步一份简历。
          </EmptyDescription>
        )}
      </EmptyHeader>
      <EmptyContent>
        {filtered ? (
          <Button variant='outline' onClick={resetFilters}>
            清空筛选
          </Button>
        ) : hasResumes ? (
          <Button
            data-share-dialog-fallback=''
            onPointerEnter={CreateShareDialog.preload}
            onFocus={CreateShareDialog.preload}
            onClick={() => open(true)}
          >
            <Plus data-icon='inline-start' />
            新建分享
          </Button>
        ) : (
          hasResumes === false && (
            <Button asChild>
              <Link to='/resume'>前往我的简历</Link>
            </Button>
          )
        )}
      </EmptyContent>
    </Empty>
  )
}
