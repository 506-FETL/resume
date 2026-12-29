import { useEffect, useState } from 'react'
import { prepareLibraryDeletion } from '@/modules/resume/flows/delete-library-resumes'
import { resumeDeletionTarget } from '@/modules/resume/contracts/deletion'

type Row = Parameters<typeof resumeDeletionTarget>[0]

type Confirmation = Awaited<ReturnType<typeof prepareLibraryDeletion>>

export function useDeletionConfirmation(open: boolean, rows: Row | Row[]) {
  const [result, setResult] = useState<{
    rows: Row | Row[]
    value?: Confirmation
    error?: string
  }>()

  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!open) {
      setResult(undefined)

      return
    }

    let active = true

    const targets = (Array.isArray(rows) ? rows : [rows]).map(
      resumeDeletionTarget,
    )

    prepareLibraryDeletion(targets)
      .then((value) => {
        if (active) setResult({ rows, value })
      })
      .catch((error: unknown) => {
        if (active)
          setResult({
            rows,
            error:
              error instanceof Error ? error.message : '关联数据读取失败。',
          })
      })

    return () => {
      active = false
    }
  }, [open, rows, retry])

  const current = result?.rows === rows ? result : undefined

  return {
    targets: current?.value?.targets,
    consequence:
      current?.value?.consequence ?? current?.error ?? '正在核对关联数据…',
    failed: !!current?.error,
    retry: () => {
      setResult(undefined)
      setRetry((n) => n + 1)
    },
  }
}
