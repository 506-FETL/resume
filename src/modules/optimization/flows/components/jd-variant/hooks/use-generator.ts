import type { DerivedStatus, GenerateVariantArgs } from '../types'
import { useCallback } from 'react'
import { useUserStore } from '@/modules/identity/adapters/account'
import useJdVariantStore, {
  makeIdleTask,
} from '@/modules/optimization/flows/variants'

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
  const accountRevision = useUserStore((state) => state.accountRevision)

  const isCurrentAccount = useCallback(
    () => useUserStore.getState().accountRevision === accountRevision,
    [accountRevision],
  )

  const task = useJdVariantStore((s) => s.tasks[parentResumeId])
  const startGenerate = useJdVariantStore((s) => s.startGenerate)
  const abortTask = useJdVariantStore((s) => s.abortTask)
  const discardTask = useJdVariantStore((s) => s.discardTask)
  const clearTask = useJdVariantStore((s) => s.clearTask)

  const matches =
    jobId === task?.job?.id && (!jobId || initialJd === task?.job?.jdText)

  const busy =
    !matches && (task?.phase === 'parsing' || task?.phase === 'rewriting')

  const state = task && matches ? task : makeIdleTask(parentResumeId)

  const generate = useCallback(
    (args: GenerateVariantArgs) => {
      if (busy || !isCurrentAccount()) return

      return jobId
        ? startGenerate(args, { id: jobId, jdText: initialJd })
        : startGenerate(args)
    },
    [startGenerate, jobId, initialJd, busy, isCurrentAccount],
  )

  function abort() {
    if (matches && isCurrentAccount()) abortTask(parentResumeId)
  }

  function discardDraft() {
    if (matches && isCurrentAccount()) return discardTask(parentResumeId)
  }

  function reset() {
    if (matches && isCurrentAccount()) clearTask(parentResumeId)
  }

  return { state, busy, generate, abort, reset, discardDraft, isCurrentAccount }
}
