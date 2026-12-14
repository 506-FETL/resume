import type { ResumeToolContext } from '@/features/optimization-tools/types'
import type { Edits, ReviewItem } from './types'
import { useMemo, useRef, useState } from 'react'
import { CheckCheck, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { restoreDialogFocus } from '@/lib/dialog-focus'
import { formatToolError } from '@/features/optimization-tools/config'
import useAtsStore from '@/pages/optimize/store'
import { Workspace, EditResume } from '../shared/workspace'
import FindingCard, { ChangePreview } from './finding-card'
import {
  buildBatchOptimizationResult,
  reviewItems,
  toggleReview,
} from './utils'
import { saveChanges } from './save'

interface FormatterToolProps {
  onResumeUpdated: (nextContext: ResumeToolContext) => void
  resumeContext: ResumeToolContext
}

const filters = ['全部建议', '可直接应用', '需核对', '已选择'] as const

export default function FormatterTool({
  resumeContext,
  onResumeUpdated,
}: FormatterToolProps) {
  const report = useAtsStore((s) => s.currentAtsConfig)
  const [filter, setFilter] = useState<(typeof filters)[number]>('全部建议')
  const [editingId, setEditingId] = useState<string>()
  const [edits, setEdits] = useState<Edits>({})
  const [selected, setSelected] = useState<string[]>([])
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(0)
  const reviewRef = useRef<HTMLButtonElement>(null)

  const items = useMemo(
    () =>
      report ? reviewItems(report.findings, resumeContext.resume, edits) : [],
    [edits, report, resumeContext.resume],
  )

  const available = items.filter((item) => item.ready && !item.conflict)

  const checked = items.filter(
    (item) => item.ready && selected.includes(item.id),
  )

  const groups = {
    全部建议: items,
    可直接应用: available,
    需核对: items.filter((item) => !item.ready || item.conflict),
    已选择: checked,
  }

  const { chosen, edits: changes } = buildBatchOptimizationResult(
    items,
    selected,
  )

  const visible = items.filter(
    (item) => groups[filter].includes(item) || item.id === editingId,
  )

  const ready = available.filter((item) => !selected.includes(item.id))

  function check(item: ReviewItem, value: boolean) {
    setSelected(toggleReview(items, selected, item, value))
  }

  async function apply() {
    if (!report || !chosen.length || applying) return

    const current = useAtsStore.getState().isReportAccountCurrent()

    setApplying(true)
    setError('')

    try {
      if (
        !(await saveChanges(
          resumeContext,
          report,
          chosen,
          changes,
          onResumeUpdated,
        ))
      )
        return

      setEditingId(undefined)
      setSaved(chosen.length)
      setSelected([])
      setFilter('全部建议')

      if (checked.length < items.length)
        toast.success('已保存 ' + chosen.length + ' 个字段，报告已同步')
    } catch (error) {
      if (current()) setError(formatToolError(error))
    } finally {
      setApplying(false)
    }
  }

  if (!items.length)
    return (
      <div className='m-auto max-w-md space-y-4 p-5 text-center' role='status'>
        <CheckCircle2 className='mx-auto size-10 text-emerald-600 dark:text-emerald-400' />
        <h3 className='text-lg font-semibold'>
          {saved ? '已保存 ' + saved + ' 个字段' : '没有待处理的建议'}
        </h3>
        {saved > 0 && (
          <p className='text-muted-foreground'>
            报告已同步，重新检测后更新评分。
          </p>
        )}
        <EditResume id={resumeContext.resumeId} />
      </div>
    )

  return (
    <>
      <Workspace
        className='md:grid-cols-[29%_minmax(0,1fr)]'
        side={
          <div
            role='group'
            aria-label='筛选修改建议'
            className='grid grid-cols-2 gap-1 md:grid-cols-1'
          >
            {filters.map((label) => (
              <Button
                key={label}
                disabled={applying}
                variant='ghost'
                aria-pressed={label === filter}
                className='justify-between gap-1 px-2 text-[13px] aria-pressed:bg-background aria-pressed:shadow-xs md:h-10 md:px-3 md:text-sm'
                onClick={() => {
                  setEditingId(undefined)
                  setFilter(label)
                }}
              >
                {label}
                <span className='text-xs text-muted-foreground tabular-nums'>
                  {groups[label].length}
                </span>
              </Button>
            ))}
          </div>
        }
      >
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h3 className='text-base font-semibold'>{filter}</h3>
          <Button
            size='sm'
            variant='outline'
            disabled={!ready.length || applying}
            onClick={() =>
              setSelected([...selected, ...ready.map((item) => item.id)])
            }
          >
            <CheckCheck />
            全选可用建议
          </Button>
        </div>
        <div inert={applying} className='space-y-5'>
          {visible.map((item) => (
            <FindingCard
              key={item.id}
              item={item}
              editing={item.id === editingId}
              onToggle={() =>
                setEditingId(editingId === item.id ? undefined : item.id)
              }
              checked={checked.includes(item)}
              onCheck={(value) => check(item, value)}
              onEdit={(value) => {
                setEdits((previous) => ({ ...previous, [item.id]: value }))
                check(item, false)
              }}
            />
          ))}
          {!visible.length && (
            <div className='space-y-3 py-8 text-center'>
              <p className='text-muted-foreground'>
                {filter === '已选择'
                  ? '还没有勾选建议。'
                  : '没有符合条件的建议。'}
              </p>
              <Button variant='outline' onClick={() => setFilter('全部建议')}>
                查看全部建议
              </Button>
            </div>
          )}
        </div>
      </Workspace>
      {error && (
        <p role='alert' className='px-4 py-2 text-sm text-destructive'>
          {error}
        </p>
      )}
      <footer className='flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-4 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] md:px-6'>
        <span role='status' className='text-sm tabular-nums'>
          已选 {checked.length} 条
          {chosen.length !== checked.length && (
            <span className='hidden text-muted-foreground sm:inline'>
              {' '}
              · 涉及 {chosen.length} 个字段
            </span>
          )}
        </span>
        <div className='flex items-center gap-1'>
          <Button
            size='sm'
            variant='ghost'
            disabled={!checked.length || applying}
            onClick={() => setSelected([])}
          >
            取消选择
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                ref={reviewRef}
                aria-busy={applying}
                disabled={!chosen.length || applying}
              >
                {applying ? (
                  <>
                    <Spinner />
                    正在保存
                  </>
                ) : (
                  '核对修改'
                )}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent
              onCloseAutoFocus={(event) =>
                restoreDialogFocus(event, reviewRef.current)
              }
              className='max-h-[90dvh] max-w-[calc(100vw-2rem)]! grid-rows-[auto_minmax(0,1fr)_auto] gap-4 p-4 sm:max-w-xl!'
            >
              <AlertDialogHeader>
                <AlertDialogTitle>确认修改这份简历？</AlertDialogTitle>
                <AlertDialogDescription>
                  涉及 {chosen.length} 个字段。
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className='min-h-0 space-y-4 overflow-y-auto overscroll-contain wrap-anywhere'>
                {chosen.map((item) => (
                  <div key={item.id} className='space-y-2'>
                    <h4 className='text-sm font-medium'>{item.field}</h4>
                    <ChangePreview item={item} />
                  </div>
                ))}
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel>取消</AlertDialogCancel>
                <AlertDialogAction onClick={apply}>
                  应用 {checked.length} 条建议
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </footer>
    </>
  )
}
