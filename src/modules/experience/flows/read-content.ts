import {
  readExperience,
  downloadExperienceOriginal,
} from '@/modules/experience/store'
import { createContentReader } from '@/modules/experience/application/read-content'

export type { ExperienceContentResult } from '@/modules/experience/application/read-content'

export const readExperienceContent = createContentReader({
  read: readExperience,
  original: downloadExperienceOriginal,
  async parse(blob, fileName) {
    const { readExperienceFile } =
      await import('@/modules/experience/adapters/read-file')

    return readExperienceFile(blob, fileName)
  },
})
