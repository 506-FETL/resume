import {
  getAllOfflineResumes as readAll,
  getOfflineResumeById as readOne,
} from '@/composition/resume/offline/local-documents'
import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'

export const getAllOfflineResumes = readAll.bind(null, resolveTemplateBinding)

export const getOfflineResumeById = readOne.bind(null, resolveTemplateBinding)
