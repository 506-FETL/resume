import type { ContextCompactionEvent } from '@/modules/assistant/application/agent/context/context-events'
import type { AssistantRunPhase } from '@/modules/assistant/contracts/run'

export interface AssistantRunIdentity {
  ownerId: string
  recoveryEpoch: number
  accountGeneration: number
  conversationId: string | null
  submissionId: string
  targetResumeId: string | null
  toolName?: string
}

export interface AssistantRun extends AssistantRunIdentity {
  runId: string
  controller: AbortController
  completion: Promise<unknown>
  startedAt: number
}

export interface AssistantRunEvent {
  runId: string
  phase: AssistantRunPhase | 'complete' | 'paused' | 'interrupted' | 'failed'
  elapsedMs: number
  toolName?: string
  identity?: AssistantRunIdentity
  compaction?: ContextCompactionEvent
  toolCallId?: string
  toolState?: string
}

export function createRunHistory(now: () => number) {
  let currentRun: AssistantRun | null = null
  const events: AssistantRunEvent[] = []

  const getAssistantRun = () => currentRun

  const getAssistantRunEvents = () => [...events]

  function recordAssistantRunPhase(phase: AssistantRunEvent['phase']) {
    if (!currentRun) return

    events.push({
      runId: currentRun.runId,
      phase,
      elapsedMs: Math.round(now() - currentRun.startedAt),
      ...(currentRun.toolName ? { toolName: currentRun.toolName } : {}),
    })

    if (events.length > 200) events.splice(0, events.length - 200)
  }

  function recordAssistantRunCompaction(event: ContextCompactionEvent) {
    if (!currentRun) return

    events.push({
      runId: currentRun.runId,
      phase: 'compacting',
      elapsedMs: Math.round(now() - currentRun.startedAt),
      compaction: event,
    })

    if (events.length > 200) events.splice(0, events.length - 200)
  }

  function recordAssistantRunToolResult(event: {
    toolName: string
    state: string
    toolCallId: string
  }) {
    if (!currentRun) return

    events.push({
      runId: currentRun.runId,
      phase: 'generating',
      elapsedMs: Math.round(now() - currentRun.startedAt),
      toolName: event.toolName,
      toolCallId: event.toolCallId,
      toolState: event.state,
    })

    if (events.length > 200) events.splice(0, events.length - 200)
  }

  function startRun(run: AssistantRun, identity: AssistantRunIdentity) {
    currentRun = run

    events.push({
      runId: run.runId,
      phase: 'preparing',
      elapsedMs: 0,
      identity: { ...identity },
    })
  }

  function finishRun(run: AssistantRun) {
    if (currentRun === run) currentRun = null
  }

  return {
    getAssistantRun,
    getAssistantRunEvents,
    recordAssistantRunCompaction,
    recordAssistantRunPhase,
    recordAssistantRunToolResult,
    startRun,
    finishRun,
  }
}
