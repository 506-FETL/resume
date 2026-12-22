import { createCollaborationStore } from '@/store/collaboration/session'
import useResumeStore from '@/store/resume/form'

export const useCollaborationStore = createCollaborationStore(() => {
  const {
    currentResumeId,
    docManager,
    syncToSupabase,
    syncError,
    getResumeFormData,
  } = useResumeStore.getState()

  return {
    currentResumeId,
    docManager,
    syncToSupabase,
    syncError,
    getResumeFormData,
  }
})
