import { useEffect, useState } from 'react'
import type { AiUserReference } from '@/modules/assistant/contracts/types'
import { resolveActiveResumeId } from '@/modules/assistant/flows/active-resume'
import { useExperienceSourcesStore } from '@/modules/experience/store'
import useUserStore from '@/modules/identity/store'
import useAssistantStore from '@/modules/assistant/store'
import {
  loadSourceScope,
  peekSourceScope,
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

  const scope = useSourceScope(needed, explicit)

  return {
    ...scope,
    ready: (explicit && !scope.conversationId) || Boolean(scope.sources),
  }
}

export function useSourceScope(needed = true, explicit = false) {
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

  const key = sourceScopeKey(target, explicit)
  const [attempt, setAttempt] = useState(0)

  const [view, setView] = useState<{
    key: string
    sources?: ExperienceSourceRelation[]
    error?: string
  }>({ key: '' })

  const cached = peekSourceScope(target, explicit)
  const sources = cached ?? (view.key === key ? view.sources : undefined)
  const error = needed && view.key === key ? view.error : undefined

  useEffect(() => {
    if (!needed || !ownerId) return

    let active = true

    if (
      !peekSourceScope(
        { ownerId, conversationId, resumeId, scopeRevision },
        explicit,
      )
    )
      setView({ key })

    loadSourceScope(
      { ownerId, conversationId, resumeId, scopeRevision },
      explicit,
    ).then(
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
  }, [
    needed,
    ownerId,
    conversationId,
    resumeId,
    scopeRevision,
    key,
    attempt,
    explicit,
  ])

  return {
    conversationId,
    resumeId,
    scopeKey: key,
    sources,
    error,
    loading: needed && !sources && !error,
    retry: () => setAttempt((value) => value + 1),
  }
}
