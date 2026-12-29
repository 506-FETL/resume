import { createSequentialRunner } from '@/modules/assistant/application/run/sequential-runner'
import {
  startRun,
  finishRun,
  recordAssistantRunPhase,
} from '@/modules/assistant/store/run-history'
import type {
  AssistantRun,
  AssistantRunIdentity,
} from '@/modules/assistant/application/run/history'

export type {
  AssistantRun,
  AssistantRunIdentity,
  AssistantRunEvent,
} from '@/modules/assistant/application/run/history'

export {
  getAssistantRun,
  getAssistantRunEvents,
  recordAssistantRunCompaction,
  recordAssistantRunToolResult,
  recordAssistantRunPhase,
} from '@/modules/assistant/store/run-history'

export const assistantRunner = createSequentialRunner()

export function executeAssistantRun<T>(
  identity: AssistantRunIdentity,
  work: (run: AssistantRun) => Promise<T>,
): Promise<T> {
  const run: AssistantRun = {
    ...identity,
    runId: crypto.randomUUID(),
    controller: new AbortController(),
    completion: Promise.resolve(),
    startedAt: performance.now(),
  }

  startRun(run, identity)

  const completion = Promise.resolve()
    .then(() => work(run))
    .then((result) => {
      recordAssistantRunPhase(
        result === 'paused'
          ? 'paused'
          : result === 'interrupted'
            ? 'interrupted'
            : 'complete',
      )

      return result
    })
    .catch((error) => {
      recordAssistantRunPhase('failed')

      throw error
    })
    .finally(() => {
      finishRun(run)
    })

  run.completion = completion

  return completion
}
