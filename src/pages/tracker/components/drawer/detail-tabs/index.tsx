import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, CircleCheck, CircleStop } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import { getEndedApplicationStage } from '@/modules/tracker/domain/process/workflow'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { APPLICATION_STATUS_CONFIG, DRAWER_TABS } from '../../../const'
import type { DrawerTab } from '../../../types'
import ViewTransition from '../../view-transition'
import ActivityTimeline from '../activity-timeline'
import Contacts from '../contacts'
import { DrawerStageDetail } from '../deferred-sections'
import { DetailColumns } from '../detail-columns'
import DrawerDocument, { ResumeSummary } from '../document'
import { JobDescriptionPanel } from '../job-description'
import JobDetailContent from '../job-detail-content'
import NextActionSection from '../next-action'
import ProgressTimeline from '../progress-timeline'
import { StageHistory } from '../stage-history'
import SubmissionList from '../submission-list'
import DrawerTabPanel from '../tab-panel'
import type { useJobDrawer } from '../use-job-drawer'
import WorkflowContent from '../workflow-content'

type Props = {
  job: JobApplication
  model: ReturnType<typeof useJobDrawer>
  boardPanel: boolean
}

export function DetailTabs({ job, model, boardPanel }: Props) {
  const {
    activeTab,
    setActiveTab,
    setViewingStage,
    viewingStage,
    flushWorkflow,
    handleStageJump,
    tabElementsRef,
    underlineId,
    reduce,
    startEditing,
  } = model

  const displayStage = viewingStage ?? job.status
  const [showSnapshot, setShowSnapshot] = useState(false)
  const terminal = job.status === 'offer' || job.status === 'rejected'
  const ResultIcon = job.status === 'offer' ? CircleCheck : CircleStop
  const endedAt = getEndedApplicationStage(job)

  const switchTab = (next: DrawerTab, stage?: ApplicationStatus) => {
    flushWorkflow(job.id).catch(() => {})

    if (next !== activeTab)
      tabElementsRef.current.get(next)?.focus({ preventScroll: true })

    setShowSnapshot(false)
    setViewingStage(stage && stage !== job.status ? stage : null)
    setActiveTab(next)
  }

  const inspect = (stage: ApplicationStatus) => switchTab('interview', stage)
  const openSubmission = () => inspect('applied')

  const materials = (
    <>
      <SubmissionList jobId={job.id} onViewDetails={openSubmission} />
      <JobDetailContent field='contacts'>
        {(contacts) => <Contacts jobId={job.id} storedContacts={contacts} />}
      </JobDetailContent>
    </>
  )

  return (
    <>
      <WorkflowContent id={job.id} label='职位流程'>
        <ProgressTimeline
          viewingStage={viewingStage}
          onStageClick={inspect}
          onChange={handleStageJump}
        />
      </WorkflowContent>
      <Tabs
        className='min-w-0 gap-0'
        value={activeTab}
        onValueChange={(value) => switchTab(value as DrawerTab)}
      >
        <TabsList
          variant='line'
          className={cn(
            'scrollbar-thin-subtle relative w-full justify-between gap-2 overflow-x-auto rounded-none border-b bg-transparent p-0 shadow-none group-data-[orientation=horizontal]/tabs:h-[46px]',
            !boardPanel &&
              '@min-[29rem]/detail:justify-start @min-[29rem]/detail:gap-9',
          )}
        >
          {DRAWER_TABS.map((tab) => (
            <TabsTrigger
              key={tab.value}
              ref={(element) => {
                if (element) tabElementsRef.current.set(tab.value, element)
                else tabElementsRef.current.delete(tab.value)
              }}
              value={tab.value}
              className='h-full flex-none rounded-none border-0 px-0 text-[13px] transition-colors after:hidden focus-visible:ring-inset data-[state=active]:font-semibold @min-[24rem]/detail:text-sm'
              style={{
                transitionDuration: `${reduce ? 0 : DURATION.fast}s`,
                transitionTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
              }}
            >
              {tab.label}
              {activeTab === tab.value && (
                <motion.span
                  aria-hidden
                  layoutId={reduce ? undefined : underlineId}
                  className='pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-foreground'
                  transition={{
                    duration: reduce ? 0 : DURATION.base,
                    ease: EASE.out,
                  }}
                />
              )}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className='relative mt-[var(--tracker-section-gap,20px)] min-w-0 @min-[43rem]/detail:mt-[26px]'>
          <AnimatePresence initial={false} mode='popLayout'>
            <DrawerTabPanel key={activeTab} value={activeTab}>
              {activeTab === 'follow-up' && (
                <DetailColumns
                  aside={
                    <>
                      <ResumeSummary onPreview={() => switchTab('documents')} />
                      {materials}
                    </>
                  }
                >
                  {terminal ? (
                    <div className='flex flex-wrap items-center gap-3'>
                      <ResultIcon aria-hidden className='size-5' />
                      <h3 className='text-lg font-semibold'>
                        {APPLICATION_STATUS_CONFIG[job.status].label}
                      </h3>
                      {endedAt && (
                        <span className='text-muted-foreground'>
                          结束于{APPLICATION_STATUS_CONFIG[endedAt].label}
                        </span>
                      )}
                    </div>
                  ) : (
                    <NextActionSection job={job} />
                  )}
                  <WorkflowContent id={job.id} label='跟进记录'>
                    <ActivityTimeline job={job} />
                  </WorkflowContent>
                </DetailColumns>
              )}
              {activeTab === 'description' && (
                <JobDescriptionPanel
                  job={job}
                  onEdit={() => startEditing('description')}
                  onViewSubmission={() => {
                    openSubmission()
                    setShowSnapshot(true)
                  }}
                />
              )}
              {activeTab === 'interview' && (
                <WorkflowContent id={job.id} label='阶段详情'>
                  <DetailColumns
                    aside={
                      <StageHistory
                        job={job}
                        displayStage={displayStage}
                        onView={inspect}
                      />
                    }
                  >
                    <div className='space-y-4'>
                      {displayStage !== job.status && (
                        <Button
                          variant='link'
                          className='h-7 px-0'
                          onClick={() => {
                            tabElementsRef.current
                              .get('interview')
                              ?.focus({ preventScroll: true })

                            inspect(job.status)
                          }}
                        >
                          <ArrowLeft aria-hidden />
                          返回当前阶段 ·{' '}
                          {APPLICATION_STATUS_CONFIG[job.status].label}
                        </Button>
                      )}
                      <ViewTransition animationKey={displayStage}>
                        {displayStage === 'applied' ? (
                          <SubmissionList
                            jobId={job.id}
                            showSnapshot={showSnapshot}
                          />
                        ) : (
                          <DrawerStageDetail displayStage={displayStage} />
                        )}
                      </ViewTransition>
                    </div>
                  </DetailColumns>
                </WorkflowContent>
              )}
              {activeTab === 'documents' && (
                <DetailColumns aside={materials}>
                  <DrawerDocument />
                </DetailColumns>
              )}
            </DrawerTabPanel>
          </AnimatePresence>
        </div>
      </Tabs>
    </>
  )
}
