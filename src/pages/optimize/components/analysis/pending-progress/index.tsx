import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { AtsEvaluationResult } from '../../../types'
import useAtsStore from '../../../store'

type Inspect = ReturnType<typeof useAtsStore.getState>['inspectProgress']

type Pending = NonNullable<Awaited<ReturnType<Inspect>>>

type Check =
  | { status: 'unknown' }
  | { status: 'ready' | 'saving'; progress: Pending }

export function PendingProgress({ report }: { report: AtsEvaluationResult }) {
  const inspect = useAtsStore((s) => s.inspectProgress)
  const reload = useAtsStore((s) => s.reloadCurrentReport)
  const [retry, setRetry] = useState(0)

  const [result, setResult] = useState<{
    report: AtsEvaluationResult
    check: Check
  }>()

  useEffect(() => {
    let active = true

    inspect(report)
      .then((progress) => {
        if (active)
          setResult(
            progress
              ? { report, check: { status: 'ready', progress } }
              : undefined,
          )
      })
      .catch(() => {
        if (active) setResult({ report, check: { status: 'unknown' } })
      })

    return () => {
      active = false
    }
  }, [inspect, report, retry])

  if (result?.report !== report) return null

  const { check } = result

  async function confirm(progress: Pending) {
    setResult({ report, check: { status: 'saving', progress } })

    try {
      await progress.confirm()
    } catch {
      setResult((previous) =>
        previous?.report === report
          ? { report, check: { status: 'unknown' } }
          : previous,
      )
    }
  }

  return (
    <div
      className='flex flex-wrap items-center gap-2 border-b p-3 text-sm'
      role='status'
    >
      {check.status === 'unknown' ? (
        <>
          暂时无法核实上次修改的报告进度。
          <Button
            size='sm'
            variant='outline'
            onClick={() => {
              setResult(undefined)

              // 确认请求也可能仅丢了回执，单查待办无法刷新已经补记的报告。
              reload().finally(() => {
                if (useAtsStore.getState().currentAtsConfig === report)
                  setRetry((n) => n + 1)
              })
            }}
          >
            重新核对
          </Button>
        </>
      ) : (
        <>
          {check.progress.titles.length > 0 && (
            <>
              <span className='min-w-0 break-words'>
                简历已保存，报告待补记。{check.progress.titles.join('、')}
              </span>
              <Button
                size='sm'
                variant='outline'
                disabled={check.status === 'saving'}
                onClick={() => confirm(check.progress)}
              >
                {check.status === 'saving' ? '正在补记' : '确认补记到报告'}
              </Button>
            </>
          )}
          {check.progress.changed && (
            <span>部分原文已变化，无法补记，请重新检测。</span>
          )}
        </>
      )}
    </div>
  )
}
