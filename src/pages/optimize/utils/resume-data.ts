import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import {
  isCloudResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import { readOwnedResumeForm } from '@/composition/resume/content/owned-content'
import { getCurrentUser } from '@/composition/identity/session'

export async function fetchResumeDataForAnalysis(
  id: string,
  isOffline: boolean,
): Promise<ResumeSchema> {
  if (isOffline) {
    const { readStoredResume } =
      await import('@/composition/resume/offline/local-availability')

    const offlineResume = await readStoredResume(id)

    if (!offlineResume) {
      throw new Error('离线简历不存在')
    }

    return normalizeResumeFormData(offlineResume.data)
  }

  if (!isCloudResumeId(id)) throw new ResumeNotFoundError()

  const user = await getCurrentUser()

  if (!user) throw new Error('用户未登录')

  const onlineResume = await readOwnedResumeForm(id, user.id)

  return normalizeResumeFormData(onlineResume)
}
