import { Spinner } from '@/components/ui/spinner'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import dayjs from 'dayjs'
import { CalendarIcon, Check, Pencil, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { TrackerCalendar } from '../deferred-calendar'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { isTrackerAccountScopeError } from '@/store/tracker/account-scope'
import useTrackerStore from '../../../store'
import { useTrackerRules } from '../../../utils/current'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

interface NextActionSectionProps {
  job: JobApplication
}

interface FollowUpDraft {
  expectedRevision: number | undefined
  action: string
  date: string | null
}

export default function NextActionSection({ job }: NextActionSectionProps) {
  const saveJobFields = useTrackerStore((state) => state.saveJobFields)
  const [draft, setDraft] = useState<FollowUpDraft | null>(null)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dateOpen, setDateOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const dateTriggerRef = useRef<HTMLButtonElement>(null)
  const dateContentRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const inputId = useId()
  const reduce = useReducedMotion()

  const expectedRevision = draft
    ? draft.expectedRevision
    : job.workflow_revision

  const action = draft?.action ?? job.next_action ?? ''
  const date = draft ? draft.date : (job.next_action_date ?? null)

  const isDirty =
    action.trim() !== (job.next_action ?? '').trim() ||
    date !== (job.next_action_date ?? null)

  const badge = useTrackerRules()?.getNextActionBadge(job)
  const selectedDate = date ? dayjs(date).toDate() : undefined
  const hasSavedAction = Boolean(job.next_action || job.next_action_date)
  const savedDate = job.next_action_date ? dayjs(job.next_action_date) : null
  const badgeLabel = saving ? '保存中' : isDirty ? '未保存' : badge?.label

  const handleOpenChange = (value: boolean) => {
    if (
      !value &&
      (contentRef.current?.contains(document.activeElement) ||
        dateContentRef.current?.contains(document.activeElement))
    )
      triggerRef.current?.focus({ preventScroll: true })

    setOpen(value)

    if (!value) setDateOpen(false)
  }

  const handleDateOpenChange = (value: boolean) => {
    if (!value && dateContentRef.current?.contains(document.activeElement))
      dateTriggerRef.current?.focus({ preventScroll: true })

    setDateOpen(value)
  }

  const chooseDate = (value: string | null) => {
    setDraft({ expectedRevision, action, date: value })
    handleDateOpenChange(false)
  }

  const handleSave = async () => {
    if (!isDirty || saving) return

    setSaving(true)

    try {
      await saveJobFields(
        job.id,
        {
          next_action: action.trim() || null,
          next_action_date: date,
        },
        expectedRevision,
      )

      setDraft(null)
      handleOpenChange(false)
    } catch (error) {
      if (isTrackerAccountScopeError(error)) return

      toast.error('保存失败', { description: getTrackerErrorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  const handleClear = async () => {
    if (saving) return

    if (!hasSavedAction) {
      setDraft(null)
      inputRef.current?.focus()

      return
    }

    setSaving(true)

    try {
      await saveJobFields(
        job.id,
        { next_action: null, next_action_date: null },
        expectedRevision,
      )

      setDraft(null)
      handleOpenChange(false)
    } catch (error) {
      if (isTrackerAccountScopeError(error)) return

      toast.error('清除失败', { description: getTrackerErrorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className='min-w-0 space-y-4'>
      <h3 className='text-[17px] font-semibold'>下次跟进</h3>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button
            ref={triggerRef}
            variant='ghost'
            aria-label='编辑跟进安排'
            className='h-auto min-h-20 w-full min-w-0 justify-start gap-4 rounded-[14px] bg-indigo-500/[0.08] p-4 text-left hover:bg-indigo-500/[0.12] aria-expanded:bg-indigo-500/[0.12]'
            style={{ transitionDuration: `${reduce ? 0 : DURATION.base}s` }}
          >
            {savedDate ? (
              <span className='flex h-16 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[10px] border border-indigo-500/20 bg-background'>
                <span className='text-xs font-medium text-indigo-600 dark:text-indigo-400'>
                  {savedDate.format('M 月')}
                </span>
                <span className='text-2xl leading-7 font-semibold tabular-nums'>
                  {savedDate.date()}
                </span>
              </span>
            ) : (
              <CalendarIcon
                aria-hidden
                className='size-5 shrink-0 text-indigo-600 dark:text-indigo-400'
              />
            )}
            <span className='min-w-0 flex-1 whitespace-normal wrap-anywhere'>
              {job.next_action || (savedDate ? '补充跟进事项' : '安排跟进')}
            </span>
            <AnimatePresence initial={false} mode='popLayout'>
              {badgeLabel && (
                <motion.span
                  key={badgeLabel}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduce ? 0 : DURATION.fast }}
                  className={cn(
                    'shrink-0 text-sm font-semibold text-indigo-600 dark:text-indigo-400',
                    badge?.tone === 'today' &&
                      'text-amber-700 dark:text-amber-400',
                    badge?.tone === 'overdue' &&
                      'text-red-700 dark:text-red-400',
                    (saving || isDirty) && 'text-muted-foreground',
                  )}
                >
                  {badgeLabel}
                </motion.span>
              )}
            </AnimatePresence>
            {!badgeLabel && (
              <Pencil
                aria-hidden
                className='size-4 shrink-0 text-muted-foreground'
              />
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          ref={contentRef}
          align='start'
          sideOffset={8}
          collisionPadding={16}
          aria-labelledby={titleId}
          inert={!open}
          className='max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-2rem)] gap-3 overflow-y-auto rounded-xl'
          style={{
            animationDuration: `${reduce ? 0 : open ? DURATION.base : DURATION.fast}s`,
            animationTimingFunction: `cubic-bezier(${(open ? EASE.out : EASE.in).join(',')})`,
          }}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            inputRef.current?.focus({ preventScroll: true })
          }}
        >
          <div className='flex items-center justify-between gap-2'>
            <h3 id={titleId} className='text-sm font-semibold'>
              跟进安排
            </h3>
            <Button
              variant='ghost'
              size='icon-sm'
              className='size-6'
              aria-label='关闭跟进安排'
              onClick={() => handleOpenChange(false)}
            >
              <X className='size-3.5' />
            </Button>
          </div>
          <div className='space-y-1.5'>
            <label htmlFor={inputId} className='text-xs text-muted-foreground'>
              事项
            </label>
            <Input
              ref={inputRef}
              id={inputId}
              aria-label='跟进事项'
              value={action}
              placeholder='例如：问问面试结果'
              disabled={saving}
              onChange={(event) =>
                setDraft({ expectedRevision, action: event.target.value, date })
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  handleSave()
                }
              }}
            />
          </div>
          <Popover open={dateOpen} onOpenChange={handleDateOpenChange}>
            <PopoverTrigger asChild>
              <Button
                ref={dateTriggerRef}
                variant='outline'
                className='w-full justify-start font-normal shadow-none'
                aria-label={`跟进日期：${date || '未设置'}`}
                disabled={saving}
              >
                <CalendarIcon className='size-3.5' />
                {selectedDate
                  ? dayjs(selectedDate).format('YYYY年M月D日')
                  : '选择日期'}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              ref={dateContentRef}
              align='start'
              collisionPadding={16}
              aria-label='选择跟进日期'
              inert={!dateOpen}
              className='w-auto max-w-[calc(100vw-2rem)] p-0'
              style={{
                animationDuration: `${reduce ? 0 : dateOpen ? DURATION.base : DURATION.fast}s`,
                animationTimingFunction: `cubic-bezier(${(dateOpen ? EASE.out : EASE.in).join(',')})`,
              }}
            >
              <div className='flex items-center gap-1 border-b p-2'>
                <Button
                  size='sm'
                  variant='ghost'
                  onClick={() => chooseDate(dayjs().format('YYYY-MM-DD'))}
                >
                  今天
                </Button>
                <Button
                  size='sm'
                  variant='ghost'
                  onClick={() =>
                    chooseDate(dayjs().add(1, 'day').format('YYYY-MM-DD'))
                  }
                >
                  明天
                </Button>
                <Button
                  size='sm'
                  variant='ghost'
                  disabled={!date}
                  onClick={() => chooseDate(null)}
                >
                  无日期
                </Button>
              </div>
              <TrackerCalendar
                mode='single'
                selected={selectedDate}
                onSelect={(value) =>
                  chooseDate(value ? dayjs(value).format('YYYY-MM-DD') : null)
                }
              />
            </PopoverContent>
          </Popover>
          <div className='flex items-center justify-between gap-2 border-t pt-3'>
            <Button
              variant='ghost'
              size='sm'
              className='px-2'
              disabled={(!hasSavedAction && !isDirty) || saving}
              onClick={handleClear}
              aria-label='清除跟进'
            >
              清除
            </Button>
            <Button
              size='sm'
              disabled={!isDirty || saving}
              onClick={handleSave}
              aria-label={saving ? '保存跟进中' : '保存跟进'}
            >
              {saving ? (
                <Spinner className='size-3.5' />
              ) : (
                <Check className='size-3.5' />
              )}
              {saving ? '保存中' : '保存'}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
