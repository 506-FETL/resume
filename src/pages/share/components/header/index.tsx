import { Plus } from 'lucide-react'
import { PageTitle } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import useShareStore from '@/modules/share/flows/store'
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
    <header className='flex flex-wrap items-center gap-x-4 gap-y-2'>
      <PageTitle className='mr-auto @min-[540px]/workspace:mr-0'>
        分享管理
      </PageTitle>
      {showManagement && <Overview />}
      {showManagement && !noResumes && (
        <Button
          className='ml-auto px-3 sm:px-4'
          data-share-dialog-fallback=''
          onPointerEnter={CreateShareDialog.preload}
          onFocus={CreateShareDialog.preload}
          onClick={() => open(true)}
        >
          <Plus data-icon='inline-start' />
          新建分享
        </Button>
      )}
    </header>
  )
}
