import { JobContextBar } from '@/app/job-context/bar'
import { History as HistoryIcon, RefreshCcw } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { Link } from 'react-router-dom'
import { PageLayout } from '@/components/layout/page-layout'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  HistoryHeaderSkeleton,
  HistoryWorkspaceSkeleton,
} from '@/app/page-skeletons/history'
import { DURATION, EASE } from '@/lib/motion'
import HistoryHeader from './components/header'
import { createDeferredComponent } from '@/components/deferred-content'
import { useActiveHistoryResumeId } from './hooks/use-active-resume-id'
import { useHistoryMotion } from './hooks/use-history-motion'
import { loadComponent } from '@/lib/loading/load-component'
import { HistoryContext, useHistoryData } from './store'
import { isCloudResumeId } from '@/modules/resume/contracts/identity'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'
import './motion.css'

const HistoryWorkspace = createDeferredComponent(
  loadComponent(() => import('./components/workspace'), 'HistoryWorkspace'),
  '历史版本工作区',
  <HistoryWorkspaceSkeleton />,
  { wrapFallback: false },
)

function History() {
  const owner = useUserStore((s) => s.currentUser?.id ?? '')
  const current = useCurrentResumeStore((s) => s.resumeId)
  const resumeId = isCloudResumeId(current) ? current : ''

  return (
    <HistoryPage
      key={owner + ':' + resumeId}
      owner={owner}
      resumeId={resumeId}
    />
  )
}

function HistoryPage({ owner, resumeId }: { owner: string; resumeId: string }) {
  const history = useHistoryData(owner, resumeId)

  const { activeResumeId, hasOptions, loading, error, reload } =
    useActiveHistoryResumeId(
      history.currentResumeMissing ? null : resumeId || null,
    )

  const waitingForContent = !activeResumeId || !history.currentResume

  const reduceMotion = useReducedMotion()
  const { surfaceProps } = useHistoryMotion()

  return (
    <HistoryContext value={history}>
      <PageLayout
        workspace
        {...surfaceProps}
        className={`${surfaceProps.className} overflow-hidden`}
      >
        <div className='shrink-0 empty:hidden [@media(max-height:500px)]:[&>div]:flex-nowrap'>
          <JobContextBar />
        </div>
        {loading ? (
          <HistoryHeaderSkeleton />
        ) : (
          <HistoryHeader
            activeResumeId={activeResumeId}
            hasOptions={hasOptions}
          />
        )}

        <AnimatePresence mode='wait' initial={false}>
          <PresenceDiv
            className='flex min-h-0 min-w-0 flex-1 flex-col'
            key={activeResumeId ?? (loading ? 'loading' : 'empty')}
            initial={
              waitingForContent
                ? false
                : { opacity: 0, y: reduceMotion ? 0 : 8 }
            }
            animate={{ opacity: 1, y: 0 }}
            exit={{
              opacity: waitingForContent ? 1 : 0,
              transition: {
                duration: reduceMotion || waitingForContent ? 0 : DURATION.fast,
              },
            }}
            transition={{
              duration: reduceMotion ? 0 : DURATION.base,
              ease: EASE.out,
            }}
          >
            {!activeResumeId && loading ? (
              <HistoryWorkspaceSkeleton />
            ) : !activeResumeId ? (
              <Empty className='min-h-0 flex-1 justify-center-safe overflow-y-auto px-4'>
                <EmptyHeader>
                  <EmptyMedia variant='icon'>
                    <HistoryIcon />
                  </EmptyMedia>
                  <EmptyTitle>
                    {error
                      ? '简历列表暂时不可用'
                      : hasOptions
                        ? '请选择一份简历'
                        : '同步后即可保存版本'}
                  </EmptyTitle>
                  {(error || !hasOptions) && (
                    <EmptyDescription>
                      {error || '先把本地简历同步到云端，或新建一份云端简历。'}
                    </EmptyDescription>
                  )}
                </EmptyHeader>
                {(error || !hasOptions) && (
                  <EmptyContent>
                    {error ? (
                      <Button variant='outline' onClick={reload}>
                        <RefreshCcw data-icon='inline-start' />
                        重新加载
                      </Button>
                    ) : (
                      <Button asChild>
                        <Link to='/resume'>前往我的简历</Link>
                      </Button>
                    )}
                  </EmptyContent>
                )}
              </Empty>
            ) : (
              <HistoryWorkspace activeResumeId={activeResumeId} />
            )}
          </PresenceDiv>
        </AnimatePresence>
      </PageLayout>
    </HistoryContext>
  )
}

export default History
