import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import { experienceFields } from '../benchmark/experience'
import type { Edits, ReviewItem } from './types'
import { useMemo, useState } from 'react'
import { CheckCircle2, ListChecks } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { formatToolError } from '@/modules/optimization/ui/tools/config'
import useAtsStore from '@/pages/optimize/store'
import { EditResume } from '../presentation/workspace'
import FindingCard from './finding-card'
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

export default function FormatterTool({
  resumeContext,
  onResumeUpdated,
}: FormatterToolProps) {
  const report = useAtsStore((s) => s.currentAtsConfig)

  const [edits, setEdits] = useState<Edits>(
    () => useAtsStore.getState().appliedSuggestionDrafts(report) ?? {},
  )

  const [selected, setSelected] = useState<string[]>([])
  const [multiple, setMultiple] = useState(false)
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  const items = useMemo(
    () =>
      report ? reviewItems(report.findings, resumeContext.resume, edits) : [],
    [edits, report, resumeContext.resume],
  )

  const sources = useMemo(
    () =>
      new Map(
        experienceFields(resumeContext.resume).map((item) => [
          item.path,
          item.label,
        ]),
      ),
    [resumeContext.resume],
  )

  const available = items.filter((i) => i.ready && !i.conflict)
  const batch = buildBatchOptimizationResult(items, selected)

  const all =
    available.length > 0 && available.every((i) => selected.includes(i.id))

  const canBulk = items.filter((item) => !item.stale).length > 1

  function check(item: ReviewItem, value: boolean) {
    setSelected(toggleReview(items, selected, item, value))
  }

  async function apply(one?: ReviewItem) {
    const { chosen, edits: changes } = one
      ? buildBatchOptimizationResult(items, toggleReview(items, [], one, true))
      : batch

    if (!report || !chosen.length || busy) return

    const current = useAtsStore.getState().isReportAccountCurrent()

    setBusy(one?.id ?? 'bulk')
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

      setSaved(true)
      setSelected([])
      setMultiple(false)

      if (Object.keys(changes).length < items.length)
        toast.success('已更新简历')
    } catch (e) {
      if (current()) setError(formatToolError(e))
    } finally {
      setBusy(undefined)
    }
  }

  if (!items.length)
    return (
      <div role='status' className='m-auto space-y-4 p-6 text-center'>
        <CheckCircle2 className='mx-auto size-8 text-emerald-700 dark:text-emerald-400' />
        <h3 className='text-base font-semibold'>
          {saved ? '已保存到简历' : '没有待处理的建议'}
        </h3>
        <EditResume id={resumeContext.resumeId} />
      </div>
    )

  return (
    <>
      <div
        aria-busy={!!busy}
        className='min-h-0 flex-1 overflow-y-auto overscroll-contain border-t px-4 md:px-8'
      >
        <div className='mx-auto max-w-3xl' inert={!!busy}>
          {canBulk && (
            <div className='sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-popover py-2'>
              <span className='text-sm text-muted-foreground'>
                {items.length} 条建议
              </span>
              <div className='flex items-center gap-1'>
                {multiple && available.length > 0 && (
                  <Button
                    size='sm'
                    variant='ghost'
                    onClick={() => {
                      const rest = selected.filter(
                        (id) => !available.some((i) => i.id === id),
                      )

                      setSelected(
                        all ? rest : [...rest, ...available.map((i) => i.id)],
                      )
                    }}
                  >
                    {all ? '取消全选' : '全选可用项'}
                  </Button>
                )}
                <Button
                  size='sm'
                  variant='ghost'
                  onClick={() => {
                    setSelected([])
                    setMultiple(!multiple)
                  }}
                >
                  {!multiple && <ListChecks />}
                  {multiple ? '取消多选' : '多选'}
                </Button>
              </div>
            </div>
          )}
          <div className='divide-y'>
            {items.map((item) => (
              <FindingCard
                key={item.id}
                item={item}
                source={sources.get(
                  item.original.locate.path.replace(/\[(\d+)\]/g, '.$1'),
                )}
                multiple={multiple && canBulk}
                saving={busy === item.id}
                onApply={() => apply(item)}
                checked={selected.includes(item.id) && item.ready}
                onCheck={(v) => check(item, v)}
                onEdit={(value) => {
                  setError('')
                  setEdits((prev) => ({ ...prev, [item.id]: value }))
                  check(item, false)
                }}
              />
            ))}
          </div>
        </div>
      </div>
      {error && (
        <p role='alert' className='border-t px-5 py-3 text-sm text-destructive'>
          {error}
        </p>
      )}
      {multiple && canBulk && (
        <footer className='flex shrink-0 items-center justify-between gap-3 border-t px-4 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] md:px-8'>
          <span className='text-sm text-muted-foreground' role='status'>
            已选 {batch.chosen.length} 处
          </span>
          <Button
            disabled={!batch.chosen.length || !!busy}
            aria-busy={!!busy}
            onClick={() => apply()}
          >
            {busy && <Spinner />}
            {batch.chosen.length && batch.chosen.every((i) => i.synced)
              ? '同步报告'
              : '应用所选修改'}
          </Button>
        </footer>
      )}
    </>
  )
}
