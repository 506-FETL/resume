import { RefreshCcw } from 'lucide-react'
import AnimatedContent from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { ShareContentSkeleton } from '@/app/page-skeletons/share'
import useMeasure from 'react-use-measure'
import {
  SHARE_DIRECTORY_CLASS,
  SHARE_RESULTS_CLASS,
  SHARE_WORKSPACE_CLASS,
  SHARE_SPLIT_WIDTH,
} from '@/modules/share/flows/const'
import useShareStore from '@/modules/share/flows/store'
import { SHARE_LIST_ID } from '../../const'
import { useLinkSelection } from '../../store'
import SharePagination from '../pagination'
import Toolbar from '../toolbar'
import Detail from '../detail'
import EmptyState from '../empty-state'
import Grid from '../grid'

export default function Content({
  showManagement,
}: {
  showManagement: boolean
}) {
  const [measure, { width }] = useMeasure()
  const { current, choose } = useLinkSelection()
  const pageShares = useShareStore((state) => state.pageShares)
  const pageLoading = useShareStore((state) => state.pageLoading)
  const pageError = useShareStore((state) => state.pageError)
  const pageLoaded = useShareStore((state) => state.pageLoaded)

  const waitingForStats = useShareStore(
    (state) => !state.pageStats && state.statsLoading && !state.statsError,
  )

  const resolvingPage = useShareStore(
    (state) => state.pageNumber > 1 && state.statsLoading,
  )

  const reloadCards = useShareStore((state) => state.reloadManagementCards)

  const hasFilter = useShareStore(
    (state) =>
      Boolean(state.pageKeyword) ||
      state.resumeFilters.length > 0 ||
      state.statusFilter !== 'all',
  )

  const contentState =
    pageShares.length === 0 &&
    (pageLoading ||
      (!pageError && (resolvingPage || (!hasFilter && waitingForStats))))
      ? 'loading'
      : pageShares.length === 0 && pageError
        ? 'error'
        : pageShares.length === 0
          ? 'empty'
          : 'content'

  const hasPartialError = pageError && pageShares.length > 0

  const split =
    showManagement &&
    width >= SHARE_SPLIT_WIDTH &&
    (contentState === 'loading' || contentState === 'content')

  const measuring = showManagement && !width

  return (
    <section
      ref={measure}
      aria-label='分享链接'
      className={SHARE_WORKSPACE_CLASS}
    >
      <div className={SHARE_DIRECTORY_CLASS}>
        {showManagement && <Toolbar fullWidth={!split && !measuring} />}
        <div
          id={SHARE_LIST_ID}
          role='region'
          aria-label='分享链接列表'
          tabIndex={0}
          className={SHARE_RESULTS_CLASS}
        >
          <AnimatedContent animationKey={hasPartialError ? 'error' : 'ready'}>
            {hasPartialError && (
              <div
                role='alert'
                className='mb-3 flex items-center justify-between gap-3 text-sm text-muted-foreground'
              >
                <p>
                  {pageLoaded
                    ? '分享链接刷新失败，已保留原有内容。'
                    : '分享列表加载失败，已显示刚创建的链接。'}
                </p>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={pageLoading}
                  onClick={() => reloadCards()}
                >
                  重试
                </Button>
              </div>
            )}
          </AnimatedContent>
          <AnimatedContent
            animationKey={contentState}
            mode='popLayout'
            className={
              contentState === 'empty' && !hasFilter
                ? 'flex min-h-full flex-col'
                : undefined
            }
          >
            {contentState === 'loading' || measuring ? (
              <ShareContentSkeleton />
            ) : contentState === 'error' ? (
              <Empty className='min-h-80 border-t border-border/60 rounded-none'>
                <EmptyHeader>
                  <EmptyMedia variant='icon'>
                    <RefreshCcw />
                  </EmptyMedia>
                  <EmptyTitle>分享链接暂时不可用</EmptyTitle>
                  <EmptyDescription>{pageError}</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button variant='outline' onClick={() => reloadCards()}>
                    <RefreshCcw data-icon='inline-start' />
                    重试
                  </Button>
                </EmptyContent>
              </Empty>
            ) : contentState === 'empty' ? (
              <EmptyState filtered={hasFilter} />
            ) : (
              <Grid
                shares={pageShares}
                selection={{ currentId: current.id, choose }}
                split={split}
              />
            )}
          </AnimatedContent>
        </div>
        {showManagement && <SharePagination />}
      </div>
      {(split || measuring) && (
        <Detail
          share={current}
          loading={measuring || contentState === 'loading'}
        />
      )}
    </section>
  )
}
