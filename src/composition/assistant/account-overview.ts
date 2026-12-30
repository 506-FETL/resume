import { bindAccountOverview } from '@/modules/assistant/adapters/account-overview'
import { readCloudResumeOverview } from '@/composition/resume/content/cloud-reads'
import { countOfflineResumes } from '@/modules/resume/public/offline-storage'
import { getOfflineResumeSummaries } from '@/modules/resume/public/offline-reads'

export const { readResumeOverview, readJobOverview } = bindAccountOverview({
  readCloud: readCloudResumeOverview,
  countLocal: countOfflineResumes,
  readLocal: getOfflineResumeSummaries,
})
