export {
  createOfflineResumeSearch,
  getOfflineResumeLibraryGroups,
  getOfflineResumeLibraryIndex,
  getOrderedOfflineResumeIds,
} from '@/modules/resume/adapters/indexeddb/library-index'

export type {
  OfflineResumeLibraryGroups,
  OfflineResumeLibraryIndex,
} from '@/modules/resume/adapters/indexeddb/library-index'

export {
  getOfflineResumeSummaries,
  getOfflineResumeSummariesByIds,
} from '@/modules/resume/adapters/indexeddb/summaries'

export {
  getOfflineResumeOptions,
  readOfflineResumeOption,
  readOfflineResumeOptionPage,
} from '@/modules/resume/adapters/indexeddb/options'

export { getDashboardOfflineResumes } from '@/modules/resume/adapters/indexeddb/dashboard'

export {
  checkOfflineResume,
  getAllOfflineResumes,
  getOfflineResumeById,
  readOfflineResumeJobDescription,
  readOfflineResumeMetadata,
  readOfflineResumeRevision,
  readOfflineResumeSection,
  readOfflineVariantMetadata,
} from '@/modules/resume/adapters/indexeddb/queries'
