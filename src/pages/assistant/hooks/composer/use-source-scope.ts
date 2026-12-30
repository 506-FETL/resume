import { useQuery } from '@tanstack/react-query'
import type { AiUserReference } from '@/modules/assistant/contracts/types'
import useAssistantStore from '@/modules/assistant/store'
import { useExperienceSourcesStore } from '@/modules/experience/store'
import { sourceScopeQuery } from '../../store/source-scope'

export function useSubmissionSources(
  references: AiUserReference[],
  needed: boolean,
) {
  const explicit = references.some(
    (ref) => ref.type === 'reference' && ref.kind === 'experience',
  )

  const ownerId = useExperienceSourcesStore((state) => state.ownerId)

  useExperienceSourcesStore((state) => state.revision)

  const conversationId = useAssistantStore(
    (state) => state.activeConversationId,
  )

  const required = needed && !!ownerId && !explicit

  const query = useQuery({
    ...sourceScopeQuery({ ownerId: ownerId ?? '', conversationId }),
    enabled: required,
  })

  return {
    explicit,
    ready: explicit || !!query.data,
    error: required && query.error,
    loading: required && query.isPending,
    retry: () => query.refetch(),
  }
}
