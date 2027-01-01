import { useSubmissionList } from './use-submission-list'
import { RecordFacts } from './record-facts'
import { RecordJd } from './record-jd'
import { ChevronDown, Pencil } from 'lucide-react'
import { DURATION } from '@/lib/motion'
import AnimatedContent from '@/components/motion/animated-content'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { ContentSkeleton } from '@/components/loading-skeleton'
import { reportWorkflowDialogFailure } from '../../../store/conflict'
import useTrackerStore from '../../../store'
import { deferDialog } from '@/components/deferred-dialog'
import SubmissionDetails from '../submission-details'
import SubmissionFileRow from '../submission-file-row'

const Preview = deferDialog(() => import('../submission-preview'), '投递原件')

const Submission = deferDialog(
  () => import('../submission-dialog'),
  '投递记录',
  'SubmissionForm',
)

export default function SubmissionList({
  jobId,
  compact = false,
}: {
  jobId: string
  compact?: boolean
}) {
  const {
    reduce,
    resource,
    sectionRef,
    editTriggerRef,
    historyTriggerRef,
    viewing,
    setViewing,
    formTarget,
    setFormTarget,
    details,
    setDetails,
    historyOpen,
    setHistoryOpen,
    readError,
    retryHistory,
    primary,
    history,
    historyError,
  } = useSubmissionList(jobId, compact)

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={compact ? '投递原件' : '投递详情'}
      className='min-w-0 space-y-4 px-1 py-1 outline-none'
    >
      {!compact && (
        <div className='flex items-center justify-between gap-3'>
          <h3 className='text-base font-semibold'>投递详情</h3>
          {primary ? (
            <Button
              ref={editTriggerRef}
              size='sm'
              variant='ghost'
              onClick={() => setDetails(primary)}
            >
              <Pencil aria-hidden className='size-3.5' />
              编辑
            </Button>
          ) : primary === null && !resource.isFetching ? (
            <Button
              size='sm'
              onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true })

                useTrackerStore
                  .getState()
                  .requestSubmission(jobId)
                  .catch(reportWorkflowDialogFailure)
              }}
            >
              记录投递
            </Button>
          ) : null}
        </div>
      )}
      <AnimatedContent
        animationKey={
          readError
            ? 'error'
            : resource.isPending
              ? 'loading'
              : primary
                ? `primary-${primary.id}`
                : 'empty'
        }
      >
        {readError ? (
          <Alert variant='destructive'>
            <AlertTitle>
              {compact ? '投递原件加载失败' : '投递详情加载失败'}
            </AlertTitle>
            <AlertDescription>{readError}</AlertDescription>
            <Button
              size='sm'
              variant='outline'
              className='mt-2 w-fit'
              onClick={() => {
                sectionRef.current?.focus({ preventScroll: true })
                resource.refetch()
              }}
            >
              重新加载
            </Button>
          </Alert>
        ) : resource.isPending ? (
          <ContentSkeleton
            label={compact ? '正在读取投递原件' : '正在加载投递详情'}
            className='p-0'
            rows={compact ? 1 : 2}
          />
        ) : compact ? (
          primary && primary.material_kind !== 'pending' ? (
            <SubmissionFileRow
              record={primary}
              onPreview={() => setViewing({ record: primary })}
            />
          ) : null
        ) : primary ? (
          <div className='space-y-4'>
            <RecordFacts record={primary} />
            {primary.material_kind !== 'pending' && (
              <SubmissionFileRow
                record={primary}
                onPreview={() => setViewing({ record: primary })}
                onCorrect={() =>
                  setFormTarget({
                    jobId,
                    correctingRecord: primary,
                    requestId: crypto.randomUUID(),
                  })
                }
              />
            )}
            <div className='space-y-2 border-t pt-3'>
              <RecordJd
                key={`${primary.id}-${primary.jd_updated_at ?? ''}`}
                recordId={primary.id}
              />
              <Collapsible
                open={historyOpen}
                onOpenChange={(next) => {
                  if (!next)
                    historyTriggerRef.current?.focus({ preventScroll: true })

                  setHistoryOpen(next)
                }}
              >
                <CollapsibleTrigger asChild>
                  <Button
                    ref={historyTriggerRef}
                    size='sm'
                    variant='ghost'
                    className='group text-muted-foreground focus-visible:ring-inset'
                  >
                    <ChevronDown
                      aria-hidden
                      className='transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none'
                      style={{
                        transitionDuration: `${reduce ? 0 : DURATION.fast}s`,
                      }}
                    />
                    更正历史{history ? `（${history.length}）` : ''}
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent
                  inert={!historyOpen}
                  aria-hidden={!historyOpen || undefined}
                  className='motion-reduce:animate-none'
                >
                  <AnimatedContent
                    animationKey={
                      historyError ? 'error' : history ? 'ready' : 'loading'
                    }
                  >
                    {historyError ? (
                      <Alert variant='destructive'>
                        <AlertTitle>更正历史加载失败</AlertTitle>
                        <AlertDescription>{historyError}</AlertDescription>
                        <Button
                          size='sm'
                          variant='outline'
                          className='mt-2 w-fit'
                          onClick={() => {
                            historyTriggerRef.current?.focus({
                              preventScroll: true,
                            })

                            retryHistory()
                          }}
                        >
                          重试
                        </Button>
                      </Alert>
                    ) : !history ? (
                      <ContentSkeleton
                        label='正在读取更正历史'
                        className='px-2.5 py-2'
                        rows={2}
                      />
                    ) : history.length === 0 ? (
                      <p className='px-2.5 py-2 text-sm text-muted-foreground'>
                        暂无历史记录
                      </p>
                    ) : (
                      <ul className='space-y-2 px-1 pt-2 pb-1'>
                        {history.map((entry) => (
                          <li
                            key={entry.id}
                            className='flex flex-wrap items-center justify-between gap-2 border-t py-2 first:border-t-0'
                          >
                            <div className='min-w-0 flex-1 basis-40 space-y-1'>
                              <p className='whitespace-pre-wrap break-words text-sm'>
                                {entry.reason ?? '更换投递原件'}
                              </p>
                              <p className='text-xs text-muted-foreground'>
                                {new Date(entry.created_at).toLocaleString()}
                              </p>
                            </div>
                            <Button
                              size='sm'
                              variant='ghost'
                              className='focus-visible:ring-inset'
                              onClick={() =>
                                setViewing({
                                  record: primary,
                                  revisionId: entry.id,
                                })
                              }
                            >
                              查看历史记录
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </AnimatedContent>
                </CollapsibleContent>
              </Collapsible>
            </div>
          </div>
        ) : (
          <p className='text-sm text-muted-foreground'>
            尚未记录投递，实际投递后可在这里记录日期和渠道。
          </p>
        )}
      </AnimatedContent>
      <Preview open={Boolean(viewing)} onClose={() => setViewing(null)}>
        {(Content, opener) =>
          viewing && (
            <Content
              key={viewing.revisionId ?? viewing.record.id}
              {...viewing}
              opener={opener}
              onClose={() => setViewing(null)}
            />
          )
        }
      </Preview>
      <Submission
        open={Boolean(formTarget)}
        onClose={() => setFormTarget(null)}
      >
        {(Content, opener) =>
          formTarget && (
            <Content
              key={formTarget.requestId}
              {...formTarget}
              opener={opener}
              fallbackFocus={() => editTriggerRef.current ?? sectionRef.current}
              onClose={() => setFormTarget(null)}
            />
          )
        }
      </Submission>
      {details && (
        <SubmissionDetails
          record={details}
          onClose={() => {
            const target = editTriggerRef.current ?? sectionRef.current

            setDetails(null)
            target?.focus({ preventScroll: true })
          }}
        />
      )}
    </section>
  )
}
