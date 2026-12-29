import { browserResumePersistence } from '@/modules/resume/flows/creation/template/browser-persistence'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import useUserStore from '@/store/user'
import { createResumeCreationStore } from '@/store/resume-creation'

import { prepareTemplateResume } from './template/prepare'
import { persistPreparedResume } from './template/persist'

export const useResumeCreationStore = createResumeCreationStore({
  prepareTemplateResume,
  persistPreparedResume,
  source: resumeTemplateSource,
  persistence: browserResumePersistence,
  getOwnerId: () => useUserStore.getState().currentUser?.id ?? null,
})
