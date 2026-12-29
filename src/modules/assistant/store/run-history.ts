import { createRunHistory } from '@/modules/assistant/application/run/history'

export const {
  getAssistantRun,
  getAssistantRunEvents,
  recordAssistantRunCompaction,
  recordAssistantRunPhase,
  recordAssistantRunToolResult,
  startRun,
  finishRun,
} = createRunHistory(() => performance.now())
