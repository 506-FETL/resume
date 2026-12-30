import type { DerivedStatus, GenerateVariantArgs } from '../types'
import { useCallback } from 'react'
import useJdVariantStore, { makeIdleTask } from '@/modules/optimization/store'

export function isVariantSource(resume: {
  derived_status?: DerivedStatus | null
}) {
  return !resume.derived_status || resume.derived_status === 'ready'
}

export function prepareVariantInput(parentResumeId: string) {
  const { tasks, clearTask } = useJdVariantStore.getState()
  const phase = tasks[parentResumeId]?.phase

  if (phase === 'success' || phase === 'error' || phase === 'aborted')
    clearTask(parentResumeId)
}

export function useJdVariantGenerator(
  parentResumeId: string,
  jobId?: string,
  initialJd = '',
) {
  const task = useJdVariantStore((s) => s.tasks[parentResumeId])
  const startGenerate = useJdVariantStore((s) => s.startGenerate)
  const abortTask = useJdVariantStore((s) => s.abortTask)
  const clearTask = useJdVariantStore((s) => s.clearTask)

  const matches =
    jobId === task?.job?.id && (!jobId || initialJd === task?.job?.jdText)

  const busy =
    !matches && (task?.phase === 'parsing' || task?.phase === 'rewriting')

  const state = task && matches ? task : makeIdleTask(parentResumeId)

  const generate = useCallback(
    (args: GenerateVariantArgs) => {
      if (busy) return

      return jobId
        ? startGenerate(args, { id: jobId, jdText: initialJd })
        : startGenerate(args)
    },
    [startGenerate, jobId, initialJd, busy],
  )

  function abort() {
    if (matches) abortTask(parentResumeId)
  }

  function reset() {
    if (matches) clearTask(parentResumeId)
  }

  return { state, busy, generate, abort, reset }
}
