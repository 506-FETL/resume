import useAssistantStore from '@/modules/assistant/store'

export interface AssistantRun {
  ownerId: string
  conversationId: string | null
  targetResumeId: string | null
  submissionId: string
  controller: AbortController
}

export async function executeAssistantRun<T>(
  identity: Omit<AssistantRun, 'controller'>,
  work: (run: AssistantRun) => Promise<T>,
) {
  const controller = new AbortController()

  useAssistantStore.setState({ abortController: controller })

  try {
    return await work({ ...identity, controller })
  } finally {
    if (useAssistantStore.getState().abortController === controller)
      useAssistantStore.setState({
        abortController: null,
        runPhase: 'idle',
        streaming: false,
        streamingParts: [],
        streamingUsage: null,
      })
  }
}
