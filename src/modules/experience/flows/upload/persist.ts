import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'
import { saveExperienceSource } from '@/modules/experience/adapters/remote/save'
import { prepareExperienceFile } from '@/modules/experience/domain/attachment'
import { createExperienceUpload } from '@/modules/experience/application/upload'

export const persistExperienceUpload = createExperienceUpload({
  ownerId: () => useExperienceSourcesStore.getState().ownerId,
  generation: () => useExperienceSourcesStore.getState().generation,
  subscribe: (listener) => useExperienceSourcesStore.subscribe(listener),
  save: saveExperienceSource,
  prepareFile: prepareExperienceFile,
  async loadTextExtractor() {
    const { extractExperienceText } =
      await import('@/modules/experience/domain/extract-text')

    return extractExperienceText
  },
})
