import { useEffect, useState } from 'react'
import type { AiUserReference } from '@/modules/assistant/contracts/types'
import { resolveActiveResumeId } from '@/flows/assistant/active-resume'
import { useExperienceSourcesStore } from '@/flows/experience/sources'
import useUserStore from '@/store/user'
import useAssistantStore from '../../store'
import {
  loadSourceScope,
  peekSourceScope,
  peekSourceScopeDetails,
  sourceScopeKey,
} from '../../store/source-scope'
import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'

export function useSubmissionSources(
  references: AiUserReference[],
  needed: boolean,
) {
  const explicit = references.some(
    (reference) =>
      reference.type === 'reference' && reference.kind === 'experience',
  )

  const scope = useSourceScope(needed && !explicit)

  return { ...scope, ready: explicit || Boolean(scope.sources) }
}

export function useSourceScope(needed = true) {
  const ownerId = useUserStore((state) => state.currentUser?.id)

  const conversationId = useAssistantStore(
    (state) => state.activeConversationId,
  )

  const scopeRevision = useAssistantStore((state) => state.sourceScopeRevision)

  useAssistantStore((state) => state.previewResumeId)
  useAssistantStore((state) => state.explicitPreviewResumeId)
  useAssistantStore((state) => state.conversations)
  useExperienceSourcesStore((state) => state.revision)

  const resumeId = resolveActiveResumeId()

  const target = {
    ownerId: ownerId ?? '',
    conversationId,
    resumeId,
    scopeRevision,
  }

  const key = sourceScopeKey(target)
  const [attempt, setAttempt] = useState(0)

  const [view, setView] = useState<{
    key: string
    sources?: ExperienceSourceRelation[]
    error?: string
  }>({ key: '' })

  const cached = peekSourceScope(target)
  const sources = cached ?? (view.key === key ? view.sources : undefined)
  const error = needed && view.key === key ? view.error : undefined

  useEffect(() => {
    if (!needed || !ownerId) return

    let active = true

    if (!peekSourceScope({ ownerId, conversationId, resumeId, scopeRevision }))
      setView({ key })

    loadSourceScope({ ownerId, conversationId, resumeId, scopeRevision }).then(
      (sources) => {
        if (active) setView({ key, sources })
      },
      (cause: unknown) => {
        if (active)
          setView({
            key,
            error: cause instanceof Error ? cause.message : '资料范围读取失败',
          })
      },
    )

    return () => {
      active = false
    }
  }, [needed, ownerId, conversationId, resumeId, scopeRevision, key, attempt])

  return {
    sources,
    ...peekSourceScopeDetails(target),
    error,
    loading: needed && !sources && !error,
    retry: () => setAttempt((value) => value + 1),
  }
}
