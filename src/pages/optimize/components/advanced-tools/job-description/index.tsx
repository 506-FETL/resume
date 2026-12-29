import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { readJobContextDescription } from '@/modules/tracker/flows/job-context'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import type { ComponentProps } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'
import { ContentSkeleton } from '@/components/loading-skeleton'
import { Files } from 'lucide-react'
import { MIN_JD_CHARS } from '@/modules/optimization/domain/variant/limits'
import { cn } from '@/lib/utils'
import {
  useCallback,
  useEffect,
  useId,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { analyzeDescription } from './analysis/analyze'
import { deferDialog } from '@/components/deferred-dialog'
import type { JdVariantDialogProps } from '@/modules/optimization/flows/components/jd-variant/components/generator-dialog'
import ExperienceEditor from '../benchmark'
import { resumeStamp } from './comparison/keywords'
import { Workspace } from '../presentation/workspace'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import useUserStore from '@/modules/identity/store'
import useAiQuotaStore from '@/modules/model/store/ai-quota'
import useCurrentResumeStore from '@/modules/resume/store/current'
import { getJobDescriptionSessionKey } from './const'
import useJobDescriptionToolStore, {
  initialSession,
  flushJobDescriptionSessions,
} from './store'
import { hasJobDescriptionAnalysisFlow } from './utils'

const AnalysisTrace = createDeferredComponent<
  ComponentProps<typeof import('./analysis/analysis-trace').default>
>(() => import('./analysis/analysis-trace'), '比对过程')

const ComparisonResultView = createDeferredComponent<
  ComponentProps<typeof import('./comparison/comparison-result').default>
>(() => import('./comparison/comparison-result'), '比对结果')

const VariantDialog = deferDialog<JdVariantDialogProps>(
  () => import('./variant-dialog'),
  '派生针对性简历',
)

interface JobDescriptionToolProps {
  resumeId: string
  resumeType: ResumeToolContext['resumeType']
  resume: ResumeToolContext['resume'] | undefined
  initialJobDescription?: Promise<string>
  loadFailed?: boolean
}

function JobDescriptionTool({
  resumeId,
  resumeType,
  resume,
  initialJobDescription,
  loadFailed,
}: JobDescriptionToolProps) {
  const unlimited = useAiQuotaStore((state) => state.quota?.unlimited)
  const owner = useUserStore((state) => state.currentUser?.id ?? 'guest')

  const jobContext = useJobContextStore((state) =>
    state.context?.userId === owner &&
    state.context.resumeId === resumeId &&
    state.context.id ===
      new URLSearchParams(window.location.search).get('jobId')
      ? state.context
      : null,
  )

  const target = getJobDescriptionSessionKey(resumeId, resumeType)
  const sessionKey = `${owner}:${jobContext ? `${jobContext.id}:` : ''}${target}`

  const legacyKey = jobContext
    ? `${jobContext.userId}:${jobContext.id}:${target}`
    : resumeType === 'online' && resume
      ? target
      : undefined

  const session =
    useJobDescriptionToolStore((state) => state.sessions[sessionKey]) ??
    initialSession

  const { update, load } = useJobDescriptionToolStore.getState()

  const {
    analysisError,
    analysisOpen,
    analysisState,
    analyzing,
    jobDescription,
    result,
  } = session

  const [jdRetry, setJdRetry] = useState(0)

  const [jdStatus, setJdStatus] = useState<'loading' | 'ready' | 'error'>(
    'ready',
  )

  const editedRef = useRef(false)

  useEffect(() => {
    load(sessionKey, legacyKey)
  }, [load, sessionKey, legacyKey])

  useEffect(() => {
    editedRef.current = false

    setJdStatus('ready')

    return flushJobDescriptionSessions
  }, [sessionKey])

  useEffect(() => {
    if (!jobContext || jobContext.resumeId !== resumeId) return

    let current = true
    const existing = useJobDescriptionToolStore.getState().sessions[sessionKey]

    const keepDraft =
      existing?.jobDescriptionEdited ?? Boolean(existing?.jobDescription)

    setJdStatus('loading')

    const source =
      jdRetry === 0 && initialJobDescription
        ? initialJobDescription
        : Promise.resolve().then(() => readJobContextDescription(jobContext))

    source.then(
      (description) => {
        if (!current) return

        if (
          !editedRef.current &&
          !keepDraft &&
          existing?.jobDescription !== description
        )
          update(sessionKey, {
            jobDescription: description,
            jobDescriptionEdited: false,
          })

        setJdStatus('ready')
      },
      () => {
        if (current) setJdStatus('error')
      },
    )

    return () => {
      current = false
    }
  }, [jobContext, resumeId, sessionKey, initialJobDescription, update, jdRetry])

  const jobDescriptionLength = jobDescription.trim().length

  const fillingDescription =
    jdStatus === 'loading' && !jobDescription && !session.jobDescriptionEdited

  const hasAnalysisFlow = useMemo(
    () => hasJobDescriptionAnalysisFlow(analysisState, analysisError),
    [analysisError, analysisState],
  )

  const stamp = useMemo(() => resume && resumeStamp(resume), [resume])

  const current = Boolean(
    stamp &&
    stamp === session.comparedResume &&
    jobDescription.trim() === session.comparedDescription,
  )

  const description = useDeferredValue(jobDescription.trim())

  const analysisDone =
    current && analysisState.status === 'complete' && Boolean(result)

  const [deriveOpen, setDeriveOpen] = useState(false)
  const navigate = useNavigate()

  const setCurrentResume = useCurrentResumeStore(
    (state) => state.setCurrentResume,
  )

  const jobDescriptionId = useId()
  const noticeId = useId()
  const canCompare = Boolean(resume && jobDescriptionLength)
  const canGenerate = jobDescriptionLength >= MIN_JD_CHARS

  const setAnalysisOpen = useCallback(
    (open: boolean) => update(sessionKey, { analysisOpen: open }),
    [sessionKey, update],
  )

  return (
    <Workspace
      className='md:grid-cols-[37%_minmax(0,1fr)]'
      side={
        <>
          <div className='space-y-3'>
            <div className='flex items-center justify-between gap-3'>
              <label
                htmlFor={jobDescriptionId}
                className='text-base font-semibold'
              >
                职位描述
              </label>
              <span className='text-xs text-muted-foreground tabular-nums'>
                {jobDescriptionLength ? jobDescriptionLength + ' 字' : ''}
              </span>
            </div>
            {jobContext && (
              <p className='text-xs text-muted-foreground'>
                {jobContext.company} · {jobContext.position}
              </p>
            )}
            <div className='relative'>
              <Textarea
                id={jobDescriptionId}
                aria-label='职位描述'
                value={jobDescription}
                aria-busy={fillingDescription}
                readOnly={analyzing}
                onChange={(event) => {
                  editedRef.current = true

                  update(
                    sessionKey,
                    {
                      jobDescription: event.target.value,
                      jobDescriptionEdited: true,
                    },
                    'draft',
                  )
                }}
                placeholder={
                  fillingDescription ? undefined : '粘贴招聘信息，找出相关经历'
                }
                className={cn(
                  'peer h-24 min-h-20 max-h-80 resize-y bg-background p-3 leading-6 placeholder:text-muted-foreground',
                  !analysisDone && 'md:h-[clamp(10rem,28dvh,16rem)]',
                )}
              />
              {fillingDescription && (
                <ContentSkeleton
                  label='正在读取岗位描述'
                  rows={2}
                  className='pointer-events-none absolute inset-x-0 top-0 p-3 peer-focus:hidden'
                />
              )}
            </div>
            {jdStatus === 'error' && (
              <div role='alert' className='flex flex-wrap items-center gap-2'>
                岗位描述读取失败。
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => setJdRetry((count) => count + 1)}
                >
                  重试
                </Button>
              </div>
            )}
          </div>
          {canCompare && (
            <div className='space-y-2'>
              <div className='flex flex-wrap gap-2'>
                {canGenerate && (
                  <Button
                    variant='outline'
                    className='grow'
                    disabled={analyzing}
                    aria-describedby={noticeId}
                    onClick={(event) => {
                      event.currentTarget.focus({ preventScroll: true })
                      setDeriveOpen(true)
                    }}
                  >
                    <Files />
                    生成岗位版简历
                  </Button>
                )}
                <Button
                  aria-describedby={noticeId}
                  variant='outline'
                  className='grow'
                  onClick={() =>
                    resume &&
                    stamp &&
                    analyzeDescription(
                      sessionKey,
                      resume,
                      jobDescription,
                      stamp,
                    )
                  }
                  disabled={analyzing}
                  aria-busy={analyzing}
                >
                  {analyzing && <Spinner />}
                  {analyzing
                    ? '正在比对'
                    : current && analysisError
                      ? '重试 AI 比对'
                      : analysisDone
                        ? '重新比对'
                        : '开始 AI 比对'}
                </Button>
              </div>
              <p
                id={noticeId}
                className='text-xs leading-5 text-muted-foreground'
              >
                AI 读取职位描述和已保存的简历正文。
                {unlimited
                  ? canGenerate && '岗位版另存为新简历。'
                  : canGenerate
                    ? '比对消耗额度 1 点，生成副本 2 点。'
                    : '比对消耗额度 1 点。'}
              </p>
            </div>
          )}
          {result && stamp && !current && jobDescriptionLength > 0 && (
            <p
              role='status'
              className='text-sm leading-6 text-muted-foreground'
            >
              内容已变更，请重新比对。
            </p>
          )}
          {(analyzing || (current && analysisError)) && hasAnalysisFlow && (
            <AnalysisTrace
              analysisError={analysisError}
              analysisOpen={analysisOpen}
              analysisState={analysisState}
              onAnalysisOpenChange={setAnalysisOpen}
            />
          )}
          <VariantDialog open={deriveOpen} onClose={() => setDeriveOpen(false)}>
            {(DialogContent, opener) => (
              <DialogContent
                open={deriveOpen}
                returnFocusTo={opener}
                onOpenChange={setDeriveOpen}
                parentResumeId={resumeId}
                jobId={jobContext?.id}
                initialJd={jobDescription.trim()}
                skipInputStep
                recentJds={[]}
                onOpenResume={(draftId) => {
                  setCurrentResume(draftId, 'default')

                  navigate(
                    jobContext
                      ? jobContextUrl('/resume/editor', jobContext.id)
                      : '/resume/editor',
                  )
                }}
              />
            )}
          </VariantDialog>
        </>
      }
    >
      {analysisDone && result && <ComparisonResultView result={result} />}
      {resume ? (
        <ExperienceEditor
          key={sessionKey}
          sessionKey={sessionKey}
          description={description}
          resume={resume}
          id={resumeId}
        />
      ) : loadFailed ? null : (
        <ContentSkeleton label='正在读取简历' rows={4} />
      )}
    </Workspace>
  )
}

export default JobDescriptionTool
