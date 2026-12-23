import { createInitializationHandoff } from '@/modules/resume/application/initialization-handoff'

export const {
  changeCreationAccount,
  beginResumeInitialization,
  takeCreatedResumeInitialization,
} = createInitializationHandoff()
