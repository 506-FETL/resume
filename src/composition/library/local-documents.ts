import {
  getAllOfflineResumes as readAll,
  getOfflineResumeById as readOne,
} from '@/modules/resume/public/offline-reads'
import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'

export const getAllOfflineResumes = readAll.bind(null, resolveTemplateBinding)

export const getOfflineResumeById = readOne.bind(null, resolveTemplateBinding)
