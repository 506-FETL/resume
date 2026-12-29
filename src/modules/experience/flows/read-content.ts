import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'
import { createContentReader } from '@/modules/experience/application/read-content'

export type { ExperienceContentResult } from '@/modules/experience/application/read-content'

export const readExperienceContent = createContentReader({
  snapshot: () => useExperienceSourcesStore.getState(),
  subscribe: (listener) => useExperienceSourcesStore.subscribe(listener),
  async parse(blob, fileName, signal) {
    const { readExperienceFile } =
      await import('@/modules/experience/adapters/read-file')

    signal.throwIfAborted()

    return readExperienceFile(blob, fileName, signal)
  },
})
