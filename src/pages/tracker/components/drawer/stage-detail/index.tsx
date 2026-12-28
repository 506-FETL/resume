import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import { useTrackerRules } from '../../../utils/current'
import {
  getApplicationStageProgress,
  getEndedApplicationStage,
} from '@/modules/tracker/domain/process/workflow'
import {
  ACTIVE_APPLICATION_STAGES,
  APPLICATION_STATUS_CONFIG,
} from '../../../const'
import { InterviewSubStages } from '../interview-sub-stages/index'
import { STAGE_TITLE } from '../stage-menu/const'
import { useStageDetail } from '../use-stage-detail'
import WorkflowDateField from '../workflow-date-field'
import WorkflowNotesEditor from '../workflow-notes-editor'
import WorkflowSaveFeedback from '../workflow-save-feedback'

interface DrawerStageDetailProps {
  displayStage: ApplicationStatus
}

export default function DrawerStageDetail({
  displayStage,
}: DrawerStageDetailProps) {
  const {
    job,
    currentStageDetail,
    saveState,
    flush,
    retry,
    updateStage,
    addRound,
    removeRound,
    updateRound,
  } = useStageDetail({ displayStage })

  const rules = useTrackerRules()

  if (!job) return null

  const saveFeedback = (
    <WorkflowSaveFeedback
      status={saveState?.status ?? 'idle'}
      error={saveState?.error}
      onRetry={retry}
    />
  )

  const date = currentStageDetail?.start_date ?? null
  const current = job.status === displayStage
  const endedAt = getEndedApplicationStage(job)

  const index = ACTIVE_APPLICATION_STAGES.findIndex(
    (stage) => stage === displayStage,
  )

  const progress = getApplicationStageProgress(job)[index]
  const days = rules?.getDaysUntil(date) ?? null

  const stateLabel = !current
    ? progress === 'completed'
      ? '已完成'
      : progress === 'skipped'
        ? '未进行'
        : '尚未进入'
    : displayStage === 'rejected'
      ? endedAt
        ? `结束于${APPLICATION_STATUS_CONFIG[endedAt].label}`
        : null
      : displayStage === 'offer' || days === null || days > 0
        ? null
        : days === 0
          ? '今天进入'
          : `已停留 ${-days} 天`

  return (
    <section
      className='space-y-5'
      aria-label={`${APPLICATION_STATUS_CONFIG[displayStage].label}详情`}
    >
      <header className='flex min-h-9 flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap items-center gap-3'>
          <h3 className='text-base font-semibold'>
            {STAGE_TITLE[displayStage]}
          </h3>
          {stateLabel && (
            <span className='border-l pl-3 text-[13px] text-muted-foreground'>
              {stateLabel}
            </span>
          )}
        </div>
        {(current || progress === 'completed' || date) && (
          <WorkflowDateField
            label={
              displayStage === 'offer'
                ? '录用日期'
                : displayStage === 'rejected'
                  ? '结束日期'
                  : '进入日期'
            }
            compact
            value={date}
            onChange={(value) => updateStage({ start_date: value }, true)}
          />
        )}
      </header>
      {displayStage === 'interview' ? (
        <InterviewSubStages
          key={job.id}
          jobId={job.id}
          subStages={job.interview_sub_stages}
          canAdd={job.status === 'interview'}
          saveStatus={saveFeedback}
          onAddSubStage={addRound}
          onDeleteSubStage={removeRound}
          onUpdateSubStage={updateRound}
          onFlush={flush}
        />
      ) : (
        <div
          className='space-y-4'
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) flush()
          }}
        >
          <div className='flex min-h-8 flex-wrap items-center justify-between gap-2'>
            <h4 className='text-[15px] font-semibold'>阶段备注</h4>
            {saveState?.status && saveState.status !== 'idle' && saveFeedback}
          </div>
          <WorkflowNotesEditor
            jobId={job.id}
            kind='stage'
            targetId={displayStage}
          />
        </div>
      )}
    </section>
  )
}
