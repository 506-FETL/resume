import { assistantCitations } from './citations'
import { ExperienceFileTurn } from '@/modules/assistant/application/agent/reading/experience-file-input'
import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'

export function createFileTurn(conversationId: string, userMessageId: string) {
  return new ExperienceFileTurn(conversationId, userMessageId, {
    citationUrl: assistantCitations().href,
    async readVersion({ sourceId, versionId }) {
      const { version } = await useExperienceSourcesStore
        .getState()
        .read(sourceId, versionId, 0, false, undefined, 0)

      return version
    },
    async render({ sourceId, versionId }, target, name, mime, signal) {
      const { isOfficeFileView, renderExperienceFileView } =
        await import('@/modules/experience/adapters/file-view/render')

      signal?.throwIfAborted()

      const blob = isOfficeFileView(name, mime)
        ? undefined
        : await useExperienceSourcesStore
            .getState()
            .original(sourceId, versionId)

      signal?.throwIfAborted()

      return renderExperienceFileView(
        blob,
        name,
        { ...target, sourceId, versionId },
        signal,
        mime,
      )
    },
  })
}
