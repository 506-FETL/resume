import {
  jobContextUrl,
  readJobContextDescription,
  useJobContextStore,
} from '@/lib/job-context'
import type { ResumeToolContext } from '@/features/optimization-tools/types'
import type { ComponentProps } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'
import { ContentSkeleton } from '@/components/loading-skeleton'
import { GitBranch, Sparkles } from 'lucide-react'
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
import { analyzeDescription } from './analyze'
import { deferDialog } from '@/components/deferred-dialog'
import type { JdVariantDialogProps } from '@/components/jd-variant/components/generator-dialog'
import { MIN_JD_CHARS } from '@/components/jd-variant/const'
import { LocalComparison } from './local-comparison'
import { resumeStamp } from './keywords'
import { Workspace } from '../shared/workspace'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import useUserStore from '@/store/user'
import useCurrentResumeStore from '@/store/resume/current'
import { getJobDescriptionSessionKey } from './const'
import useJobDescriptionToolStore, {
  initialSession,
  flushJobDescriptionSessions,
} from './store'
import { hasJobDescriptionAnalysisFlow } from './utils'

const AnalysisTrace = createDeferredComponent<
  ComponentProps<typeof import('./analysis-trace').default>
>(() => import('./analysis-trace'), '比对过程')

const ComparisonResultView = createDeferredComponent<
  ComponentProps<typeof import('./comparison-result').default>
>(() => import('./comparison-result'), '比对结果')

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

  const canDerive = analysisDone && jobDescriptionLength >= MIN_JD_CHARS

  const [deriveOpen, setDeriveOpen] = useState(false)
  const navigate = useNavigate()

  const setCurrentResume = useCurrentResumeStore(
    (state) => state.setCurrentResume,
  )

  const jobDescriptionId = useId()
  const noticeId = useId()
  const canCompare = Boolean(resume && jobDescriptionLength)

  const setAnalysisOpen = useCallback(
    (open: boolean) => update(sessionKey, { analysisOpen: open }),
    [sessionKey, update],
  )

  return (
    <Workspace
      className='md:grid-cols-[38%_minmax(0,1fr)]'
      side={
        <>
          <div className='space-y-3'>
            <label
              htmlFor={jobDescriptionId}
              className='block text-base font-semibold'
            >
              职位描述
            </label>
            {jobContext && (
              <p className='text-xs text-muted-foreground'>
                {jobContext.company} · {jobContext.position}
              </p>
            )}
            <div className='relative'>
              <Textarea
                id={jobDescriptionId}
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
                  fillingDescription ? undefined : '粘贴岗位职责和任职要求'
                }
                className='peer max-h-96 min-h-36 resize-y bg-background p-3 leading-6 md:min-h-60'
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
          <div className='space-y-2'>
            {canCompare && (
              <p
                id={noticeId}
                className='text-xs leading-5 text-balance text-muted-foreground'
              >
                发送职位描述和简历正文（不含基本信息栏），消耗额度。
              </p>
            )}
            <Button
              aria-describedby={canCompare ? noticeId : undefined}
              className='w-full'
              onClick={() =>
                resume &&
                stamp &&
                analyzeDescription(sessionKey, resume, jobDescription, stamp)
              }
              disabled={analyzing || !canCompare}
              aria-busy={analyzing}
            >
              {analyzing ? <Spinner /> : <Sparkles />}
              {analyzing
                ? '正在比对'
                : current && analysisError
                  ? '重试 AI 比对'
                  : analysisDone
                    ? '重新比对'
                    : '开始 AI 比对'}
            </Button>
            {analysisDone &&
              (canDerive ? (
                <Button
                  variant='outline'
                  className='w-full'
                  onClick={() => setDeriveOpen(true)}
                >
                  <GitBranch />
                  生成岗位版简历
                </Button>
              ) : (
                <p className='text-xs leading-5 text-muted-foreground'>
                  再补 {MIN_JD_CHARS - jobDescriptionLength}{' '}
                  字可生成岗位版简历。
                </p>
              ))}
          </div>
          {result && stamp && !current && (
            <p
              role='status'
              className='text-sm leading-6 text-muted-foreground'
            >
              内容已变更，请重新比对。
            </p>
          )}
          {(analyzing || current) && hasAnalysisFlow && (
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
        <LocalComparison
          description={description}
          resume={resume}
          id={resumeId}
          aiTerms={
            analysisDone && result ? result.extractedKeywords : undefined
          }
        />
      ) : loadFailed ? null : (
        <ContentSkeleton label='正在读取简历' rows={4} />
      )}
    </Workspace>
  )
}

export default JobDescriptionTool
