import {
  downloadBackup as download,
  restoreBackup as restore,
} from '@/composition/resume/offline/backup'
import { getOfflineResumeById } from './local-documents'

export const downloadBackup = download.bind(null, getOfflineResumeById)

export const restoreBackup = restore.bind(null, getOfflineResumeById)
