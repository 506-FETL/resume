import useJdVariantStore, { makeIdleTask } from '@/modules/optimization/store'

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

  function generate(jdText: string) {
    const args = { parentResumeId, jdText }

    return jobId
      ? startGenerate(args, { id: jobId, jdText: initialJd })
      : startGenerate(args)
  }

  return {
    state,
    busy,
    generate,
    abort: () => abortTask(parentResumeId),
    reset: () => clearTask(parentResumeId),
  }
}
