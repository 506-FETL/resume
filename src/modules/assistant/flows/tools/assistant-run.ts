import { createSequentialRunner } from '@/modules/assistant/application/run/sequential-runner'

export interface AssistantRun {
  ownerId: string
  accountGeneration: number
  conversationId: string | null
  submissionId: string
  targetResumeId: string | null
  controller: AbortController
}

export const assistantRunner = createSequentialRunner()

export function executeAssistantRun<T>(
  identity: Omit<AssistantRun, 'controller'>,
  work: (run: AssistantRun) => Promise<T>,
) {
  return work({ ...identity, controller: new AbortController() })
}
