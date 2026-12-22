import { useExperienceSourcesStore } from '@/flows/experience/sources'
import { saveExperienceSource } from '@/modules/experience/adapters/remote/api'
import { prepareExperienceFile } from '@/modules/experience/adapters/files/file'
import { createExperienceUpload } from '@/modules/experience/application/upload'

export const persistExperienceUpload = createExperienceUpload({
  generation: () => useExperienceSourcesStore.getState().generation,
  subscribe: (listener) => useExperienceSourcesStore.subscribe(listener),
  save: saveExperienceSource,
  prepareFile: prepareExperienceFile,
  async loadTextExtractor() {
    const { extractExperienceText } =
      await import('@/modules/experience/adapters/files/extract')

    return extractExperienceText
  },
})
