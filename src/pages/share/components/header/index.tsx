import { Plus } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import useShareStore from '@/store/share'
import Overview from '../overview'
import { CreateShareDialog } from '../create-dialog/deferred'

export default function Header({
  showManagement,
}: {
  showManagement: boolean
}) {
  const noResumes = useShareStore(
    (state) =>
      state.pageStats?.hasResumes === false && state.pageShares.length === 0,
  )

  const open = useShareStore((state) => state.setCreateDialogOpen)

  return (
    <div className='space-y-2'>
      <PageHeader
        title='分享管理'
        actions={
          showManagement &&
          !noResumes && (
            <Button
              className='h-9 shrink-0 px-3 text-xs sm:text-sm'
              data-share-dialog-fallback=''
              onPointerEnter={CreateShareDialog.preload}
              onFocus={CreateShareDialog.preload}
              onClick={() => open(true)}
            >
              <Plus data-icon='inline-start' />
              新建分享
            </Button>
          )
        }
      />
      {showManagement && <Overview />}
    </div>
  )
}
