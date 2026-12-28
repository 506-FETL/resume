import type { useActivityTimeline } from '../use-activity-timeline'
import type {
  TrackerActivity,
  TrackerActivityType,
} from '@/modules/tracker/contracts/jobs'
import dayjs from 'dayjs'
import {
  CalendarClock,
  Check,
  CircleDot,
  GitCommitHorizontal,
  MessageSquareText,
  Pencil,
  Trash2,
  X,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { PresenceListItem } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { DURATION, EASE, SPRING } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import { APPLICATION_STATUS_CONFIG } from '../../../../const'
import { STAGE_ICON } from '../../stage-menu/const'

const TYPE_ICON: Record<TrackerActivityType, typeof CircleDot> = {
  status_change: GitCommitHorizontal,
  workflow_resume: GitCommitHorizontal,
  interview: STAGE_ICON.interview,
  follow_up: CalendarClock,
  note: MessageSquareText,
}

// 阶段统计仍按原记录识别历史事件，只调整展示文案。
function entryText({ type, label, note }: TrackerActivity) {
  if (type !== 'status_change') return { label, note }

  if (label === '结束流程于「已结束」')
    return {
      label: '流程已结束',
      note: note?.replace(/^结束于：/, '结束前阶段为'),
    }

  if (label === '推进到「已录用」')
    return { label: '已录用', note: note?.replace(/^录用于：/, '录用前阶段为') }

  return { label, note }
}

export function TimelineEntries({
  model,
}: {
  model: ReturnType<typeof useActivityTimeline>
}) {
  const {
    reduce,
    saving,
    setPendingDeleteActivity,
    setDeleteOpen,
    editingId,
    editDraft,
    setEditDraft,
    selectMode,
    selectedIds,
    deleteTriggerRef,
    deletingConfirmedRef,
    sorted,
    notes,
    layoutKey,
    startEdit,
    cancelEdit,
    handleEditSave,
    toggleSelected,
  } = model

  return (
    <ol aria-label='跟进时间线' className='relative flex flex-col'>
      <AnimatePresence initial={false} mode='popLayout'>
        {sorted.map((activity, index) => {
          const stage = activity.type === 'status_change' && activity.to_stage

          const Icon = stage
            ? STAGE_ICON[stage]
            : (TYPE_ICON[activity.type] ?? CircleDot)

          const editable = activity.type === 'note' && notes.has(activity.id)
          const isChecked = selectedIds.has(activity.id)
          const { label, note } = entryText(activity)

          return (
            <PresenceListItem
              key={activity.id}
              layout={reduce ? false : 'position'}
              layoutDependency={`${layoutKey}-${selectMode}-${editingId}`}
              initial={reduce ? false : { opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{
                opacity: 0,
                transition: {
                  duration: reduce ? 0 : DURATION.fast,
                  delay: 0,
                  ease: EASE.out,
                },
              }}
              transition={
                reduce
                  ? { duration: 0 }
                  : {
                      duration: DURATION.base,
                      delay: Math.min(index, 8) * 0.03,
                      ease: EASE.out,
                      layout: SPRING.layout,
                    }
              }
              className={cn(
                'group flex min-h-[68px] gap-3 @min-[43rem]/detail:min-h-[74px]',
                editable &&
                  selectMode &&
                  'cursor-pointer rounded-md hover:bg-muted/40',
              )}
              onClick={
                editable && selectMode && !saving
                  ? () => toggleSelected(activity.id)
                  : undefined
              }
            >
              {editable && selectMode && (
                <div className='flex h-8 shrink-0 items-center self-start'>
                  <Checkbox
                    checked={isChecked}
                    disabled={saving}
                    aria-label={`选择记录：${label}`}
                    onClick={(event) => event.stopPropagation()}
                    onCheckedChange={() => toggleSelected(activity.id)}
                  />
                </div>
              )}
              <div className='flex flex-col items-center'>
                <span className='mt-0.5 flex size-[30px] shrink-0 items-center justify-center rounded-full bg-muted text-foreground/75'>
                  <Icon aria-hidden className='size-[15px]' />
                </span>
                <span className='mt-1 mb-0.5 w-px flex-1 bg-border group-last:hidden' />
              </div>
              <div className='flex min-w-0 flex-1 items-start justify-between gap-2 pt-0.5 pb-5'>
                {editable && editingId === activity.id && !selectMode ? (
                  <div className='flex min-w-0 flex-1 items-center gap-2'>
                    <Input
                      autoFocus
                      value={editDraft}
                      className='h-8'
                      disabled={saving}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing)
                          handleEditSave()
                        else if (e.key === 'Escape') {
                          e.preventDefault()
                          cancelEdit()
                        }
                      }}
                    />
                    <Button
                      variant='ghost'
                      size='icon-sm'
                      aria-label='保存修改'
                      disabled={saving || !editDraft.trim()}
                      onClick={handleEditSave}
                    >
                      <Check className='size-3.5' />
                    </Button>
                    <Button
                      variant='ghost'
                      size='icon-sm'
                      aria-label='取消编辑'
                      disabled={saving}
                      onClick={cancelEdit}
                    >
                      <X className='size-3.5' />
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className='min-w-0 flex-1'>
                      <p className='text-sm leading-5 wrap-anywhere'>{label}</p>
                      {note && (
                        <p className='mt-0.5 text-xs text-muted-foreground wrap-anywhere'>
                          {note}
                        </p>
                      )}
                      {activity.resume_details && (
                        <div className='mt-1 space-y-1 text-xs text-muted-foreground wrap-anywhere'>
                          <p>
                            {activity.resume_details.date} · 恢复到
                            {
                              APPLICATION_STATUS_CONFIG[
                                activity.resume_details.target
                              ].label
                            }
                          </p>
                          {activity.resume_details.ended_detail && (
                            <p>
                              上次结束：
                              {activity.resume_details.ended_detail
                                .start_date ?? '日期未知'}
                              {activity.resume_details.ended_detail.notes
                                ? ` · ${resumeHtmlToText(activity.resume_details.ended_detail.notes)}`
                                : ''}
                            </p>
                          )}
                        </div>
                      )}
                      <p className='mt-1.5 flex flex-wrap items-center gap-x-3 text-xs leading-[17px] text-muted-foreground tabular-nums'>
                        <time dateTime={activity.at}>
                          {dayjs(activity.at).format(
                            dayjs(activity.at).year() === dayjs().year()
                              ? 'M 月 D 日 HH:mm'
                              : 'YYYY 年 M 月 D 日 HH:mm',
                          )}
                        </time>
                        <span className='inline-flex items-center gap-3'>
                          <span aria-hidden>·</span>
                          {stage
                            ? APPLICATION_STATUS_CONFIG[stage].label
                            : {
                                status_change: '阶段变更',
                                workflow_resume: '恢复流程',
                                interview: '面试',
                                follow_up: '跟进安排',
                                note: '备注',
                              }[activity.type]}
                        </span>
                      </p>
                    </div>
                    {editable && !selectMode && (
                      <div
                        className='ml-auto flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100'
                        style={{
                          transitionDuration: `${reduce ? 0 : DURATION.fast}s`,
                          transitionTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
                        }}
                      >
                        <Button
                          variant='ghost'
                          size='icon-sm'
                          aria-label='编辑记录'
                          disabled={saving}
                          onClick={() => startEdit(activity)}
                        >
                          <Pencil className='size-3.5' />
                        </Button>
                        <Button
                          variant='ghost'
                          size='icon-sm'
                          aria-label='删除记录'
                          disabled={saving}
                          onClick={(event) => {
                            deleteTriggerRef.current = event.currentTarget
                            deletingConfirmedRef.current = false
                            setPendingDeleteActivity(activity)
                            setDeleteOpen(true)
                          }}
                        >
                          <Trash2 className='size-3.5' />
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </PresenceListItem>
          )
        })}
      </AnimatePresence>
    </ol>
  )
}
