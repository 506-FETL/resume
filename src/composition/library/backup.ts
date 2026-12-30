import {
  downloadBackup as download,
  restoreBackup as restore,
} from '@/modules/resume/public/backup'
import { getOfflineResumeById } from './local-documents'

export const downloadBackup = download.bind(null, getOfflineResumeById)

export const restoreBackup = restore.bind(null, getOfflineResumeById)
