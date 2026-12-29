import { bindAccountOverview } from '@/modules/assistant/adapters/account-overview'
import { readCloudResumeOverview } from '@/modules/resume/adapters/supabase/cloud-reads'
import { countOfflineResumes } from '@/modules/resume/adapters/indexeddb/offline-storage'
import { getOfflineResumeSummaries } from '@/modules/resume/adapters/indexeddb/summaries'

export const { readResumeOverview, readJobOverview } = bindAccountOverview({
  readCloud: readCloudResumeOverview,
  countLocal: countOfflineResumes,
  readLocal: getOfflineResumeSummaries,
})
