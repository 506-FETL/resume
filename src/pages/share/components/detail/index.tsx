import { FileUser, LockKeyhole, Link2Off } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { ShareDetailSkeleton } from '@/components/page-skeletons/share'
import { Button } from '@/components/ui/button'
import { SHARE_DETAIL_CLASS, SHARE_STATUS_META } from '@/features/share/const'
import { deriveShareStatus } from '@/features/share/utils'
import { SHARE_DETAIL_ID } from '../../const'
import { linkName } from '../../utils'
import type { Share } from '../../types'

const Preview = lazy(() => import('./preview'))

export default function Detail({
  share,
  loading,
}: {
  share?: Share
  loading: boolean
}) {
  const status = share && deriveShareStatus(share)

  const blocked =
    status && status !== 'active'
      ? '链接' + SHARE_STATUS_META[status].label
      : share?.has_password
        ? '此链接需要密码'
        : null

  const Icon = status === 'active' ? LockKeyhole : Link2Off

  return (
    <aside
      id={SHARE_DETAIL_ID}
      aria-label='访客预览'
      className={SHARE_DETAIL_CLASS}
    >
      {loading || !share ? (
        <div className='px-5 pt-14'>
          <ShareDetailSkeleton />
        </div>
      ) : (
        <>
          <div className='flex min-w-0 shrink-0 items-center gap-2 px-5 py-4 text-[13px]'>
            <FileUser className='size-4 shrink-0 text-muted-foreground' />
            <span className='truncate font-medium'>
              {share.display_name || '未命名简历'}
              <span className='ml-2 text-muted-foreground font-normal'>
                / {linkName(share)}
              </span>
            </span>
            <span className='ml-auto shrink-0 text-xs text-muted-foreground'>
              访客预览
            </span>
          </div>
          {blocked ? (
            <div className='flex flex-1 flex-col items-center justify-center gap-3 pb-14 text-sm text-muted-foreground'>
              <Icon className='size-6' />
              {blocked}
            </div>
          ) : (
            <div
              className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
              key={[
                share.id,
                share.currentReleaseId,
                share.documentRevision,
                share.updated_at,
                share.showPhone,
                share.showEmail,
              ].join(':')}
              tabIndex={0}
              aria-label='简历正文'
              role='region'
            >
              <ErrorBoundary
                fallbackRender={({ resetErrorBoundary }) => (
                  <div
                    role='alert'
                    className='flex h-full flex-col items-center justify-center gap-3 pb-12 text-sm text-muted-foreground'
                  >
                    暂时无法预览简历
                    <Button
                      variant='outline'
                      size='sm'
                      onClick={resetErrorBoundary}
                    >
                      重试预览
                    </Button>
                  </div>
                )}
              >
                <Suspense fallback={<ShareDetailSkeleton />}>
                  <Preview
                    token={share.token}
                    title={share.display_name || '未命名简历'}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          )}
        </>
      )}
    </aside>
  )
}
