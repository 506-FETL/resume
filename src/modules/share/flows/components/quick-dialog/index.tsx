import QueryProvider from '@/lib/data/query-provider'
import useQuickShare from '@/modules/share/store/quick-dialog'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import useUserStore from '@/modules/identity/store'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import type { SnapshotProvider } from '../../types'
import type {
  CreateShareOptions,
  ShareVersionSelection,
} from '@/modules/share/contracts/share.types'
import { memo, useId, useLayoutEffect, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { createDeferredComponent } from '@/components/deferred-content'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import useShareStore, {
  readShareGeneration,
  useDialogShares,
} from '@/modules/share/store'
import { captureSubmission } from '@/modules/share/flows/publication/guard'
import { IncompleteShareCreation } from '@/modules/share/contracts/publication'
import ArchiveDialog from '../archive-dialog'
import DeleteDialog from '../delete-dialog'
import SettingsDialog from '../settings-dialog'
import VersionDialog from '../version-dialog'
import ShareDrawer from '../share-drawer'

const QuickDialogContent = createDeferredComponent(
  () => import('./content'),
  '分享面板',
  <LoadingRegion label='正在加载分享面板' className='space-y-6'>
    <Skeleton className='h-16 w-full' />
    <Skeleton className='h-16 w-full' />
    <div className='grid gap-4 sm:grid-cols-2'>
      <Skeleton className='h-16' />
      <Skeleton className='h-16' />
    </div>
    <div className='space-y-2'>
      <h3 className='text-sm font-medium'>访问权限</h3>
      <Skeleton className='h-48 w-full rounded-xl' />
    </div>
    <div className='space-y-3 border-t pt-5'>
      <h3 className='text-sm font-medium'>已有链接</h3>
      <Skeleton className='h-4 w-2/3' />
    </div>
  </LoadingRegion>,
  { wrapFallback: false },
)

interface QuickDialogProps {
  returnFocusTo?: HTMLElement | null
  getSnapshot: SnapshotProvider
}

function QuickDialogPanel({ getSnapshot, returnFocusTo }: QuickDialogProps) {
  const ownerUserId = useUserStore((state) => state.currentUser?.id ?? null)

  const target = useQuickShare((state) => state.target)
  const openForResumeId = target?.resumeId ?? null
  const openForResumeName = target?.resumeName ?? null
  const pendingShareIds = useShareStore((state) => state.pendingShareIds)
  const { closeDialog } = useQuickShare.getState()

  const { shares, dialogLoading, dialogError } =
    useDialogShares(openForResumeId)

  const { createRelease, loadDialogShares } = useShareStore.getState()

  const navigate = useNavigate()
  const formId = useId()
  const [submitting, setSubmitting] = useState(false)
  const [contentReady, setContentReady] = useState(false)

  const open = Boolean(openForResumeId)

  const currentDisplay = useMemo(
    () => ({
      ownerUserId,
      resumeId: openForResumeId,
      resumeName: openForResumeName,
      shares,
      loading: dialogLoading,
      error: dialogError,
    }),
    [
      ownerUserId,
      openForResumeId,
      openForResumeName,
      shares,
      dialogLoading,
      dialogError,
    ],
  )

  const [retainedDisplay, setRetainedDisplay] = useState<
    typeof currentDisplay | null
  >(null)

  useLayoutEffect(() => {
    if (open) setRetainedDisplay(currentDisplay)
  }, [currentDisplay, open])

  // store 关窗时清空列表，退出画面保留到抽屉卸载；切换账户立即失效。
  const display = open
    ? currentDisplay
    : retainedDisplay?.ownerUserId === ownerUserId
      ? retainedDisplay
      : null

  const handleCreate = async (
    selection: ShareVersionSelection,
    options: CreateShareOptions,
  ) => {
    if (!openForResumeId) return false

    const { generation, assertCurrent } = captureSubmission()

    const job = useJobContextStore.getState().context

    try {
      const result = await createRelease(
        openForResumeId,
        {
          selection,
          displayName: openForResumeName,
          getCurrentSource: () => getSnapshot(),
        },
        {
          ...options,
          jobId: job?.resumeId === openForResumeId ? job.id : undefined,
        },
      )

      assertCurrent()

      toast.success(
        result === 'replayed'
          ? '已找回上次创建的链接，请核对原有设置'
          : '分享链接已生成',
      )

      return true
    } catch (error) {
      if (generation !== readShareGeneration()) return false
      if (error instanceof IncompleteShareCreation) throw error

      toast.error(error instanceof Error ? error.message : '生成失败，请重试')

      return false
    }
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) closeDialog()
  }

  return (
    <>
      <ShareDrawer
        returnFocusTo={returnFocusTo}
        open={open}
        busy={submitting}
        onOpenChange={handleOpenChange}
        onClosed={() => setRetainedDisplay(null)}
        title={`分享「${display?.resumeName || '简历'}」`}
        description='生成新链接，或在下方管理这份简历已有的链接。'
        footer={
          <>
            <Button
              type='button'
              variant='ghost'
              className='mr-auto px-2'
              disabled={submitting}
              onClick={() => {
                closeDialog()
                navigate('/share')
              }}
            >
              分享管理 →
            </Button>
            <Button
              type='submit'
              form={formId}
              disabled={submitting || !contentReady}
            >
              {submitting ? (
                <Spinner data-icon='inline-start' />
              ) : (
                <Plus data-icon='inline-start' />
              )}
              {submitting ? '正在生成…' : '生成分享链接'}
            </Button>
          </>
        }
      >
        <QuickDialogContent
          display={display}
          formId={formId}
          submitting={submitting}
          setSubmitting={setSubmitting}
          pendingShareIds={pendingShareIds}
          onReadyChange={setContentReady}
          onCreate={handleCreate}
          onRetryShares={() => {
            if (openForResumeId) loadDialogShares(openForResumeId)
          }}
        />
      </ShareDrawer>
      <ArchiveDialog />
      <SettingsDialog />
      <DeleteDialog />
      <VersionDialog getCurrentSnapshot={async () => getSnapshot()} />
    </>
  )
}

// 简历库和编辑器可在本地使用，不经过需要登录的页面入口。
export default memo(function QuickDialog(props: QuickDialogProps) {
  return (
    <QueryProvider>
      <QuickDialogPanel {...props} />
    </QueryProvider>
  )
})
