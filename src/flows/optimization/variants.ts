import library from '@/store/resume-library'
import { createVariantStore } from '@/store/jd-variant'
import { markDraftFailed } from '@/composition/optimization/lineage'

export { makeIdleTask } from '@/store/jd-variant/types'

const useJdVariantStore = createVariantStore({
  async generate(args, scope) {
    const [{ runGeneration }, model] = await Promise.all([
      import('@/composition/optimization/generate-variant'),
      import('@/flows/model/structured'),
    ])

    return runGeneration(args, scope, model)
  },
  onDraftWritten({ draftId, revision }) {
    library.getState().invalidateLibraryUpdate(draftId, revision)
  },
  markDraftFailed,
  async loadDiscardDraft() {
    const { discardLibraryDraft } =
      await import('@/flows/resume/delete-library-resumes')

    return discardLibraryDraft
  },
})

export default useJdVariantStore
