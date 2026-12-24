import { bindAccountOverview } from '@/modules/assistant/adapters/account-overview'
import { readCloudResumeOverview } from '@/composition/resume/content/scope-reads'
import { countOfflineResumes } from '@/composition/resume/offline/local-availability'
import { getOfflineResumeSummaries } from '@/composition/resume/catalog/local-library'

export const { readResumeOverview, readJobOverview } = bindAccountOverview({
  readCloud: readCloudResumeOverview,
  countLocal: countOfflineResumes,
  readLocal: getOfflineResumeSummaries,
})
