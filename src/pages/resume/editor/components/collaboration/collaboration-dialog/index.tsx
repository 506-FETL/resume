import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { createDeferredComponent } from '@/components/deferred-content'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogHeader as ModalHeader,
} from '@/components/ui/dialog'
import { useCollaborationPanel } from '../context'

function CollaborationSkeleton() {
  const { isSharing } = useCollaborationPanel()

  return (
    <LoadingRegion label='正在加载协作设置' className='space-y-4'>
      {isSharing && (
        <div className='space-y-2'>
          <p className='text-sm text-muted-foreground'>分享链接</p>
          <Skeleton className='h-9 w-full' />
        </div>
      )}
      <Skeleton className='h-4 w-3/4' />
      <div className='flex justify-end gap-2'>
        <Skeleton className='h-9 w-16' />
        <Skeleton className='h-9 w-24' />
      </div>
    </LoadingRegion>
  )
}

const CollaborationDialogContent = createDeferredComponent(
  () => import('./content/index'),
  '协作设置',
  <CollaborationSkeleton />,
  { wrapFallback: false },
)

export function CollaborationDialog() {
  const {
    collabDialogOpen,
    setCollaborationDialogOpen,
    isSharing,
    participantCount,
  } = useCollaborationPanel()

  return (
    <Dialog open={collabDialogOpen} onOpenChange={setCollaborationDialogOpen}>
      <DialogContent className='max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg'>
        <ModalHeader>
          <DialogTitle>
            {isSharing ? '实时协作已开启' : '开启实时协作'}
          </DialogTitle>
          <DialogDescription>
            {isSharing
              ? `持有链接的人可加入编辑。当前协作人数：${participantCount}`
              : '持有链接的人可共同编辑，修改会实时同步并自动保存。'}
          </DialogDescription>
        </ModalHeader>
        <CollaborationDialogContent />
      </DialogContent>
    </Dialog>
  )
}
