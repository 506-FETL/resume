import { accountIdentity } from '@/modules/identity/store/account'
import { saveExperienceSource } from '@/modules/experience/adapters/remote/save'
import { prepareExperienceFile } from '@/modules/experience/domain/attachment'
import { createExperienceUpload } from '@/modules/experience/application/upload'

export const persistExperienceUpload = createExperienceUpload({
  ownerId: () => accountIdentity.getState().userId,
  save: saveExperienceSource,
  prepareFile: prepareExperienceFile,
  async loadTextExtractor() {
    const { extractExperienceText } =
      await import('@/modules/experience/domain/extract-text')

    return extractExperienceText
  },
})
