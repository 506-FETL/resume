import library from '@/store/resume-library'
import { createVariantStore } from '@/store/jd-variant'
import { markDraftFailed } from '@/modules/optimization/adapters/lineage-service'

export { makeIdleTask } from '@/store/jd-variant/types'

const useJdVariantStore = createVariantStore({
  async generate(args, scope) {
    const [{ runGeneration }, model] = await Promise.all([
      import('@/modules/optimization/application/generate-variant'),
      import('@/modules/model/flows/structured'),
    ])

    return runGeneration(args, scope, model)
  },
  onDraftWritten({ draftId, revision }) {
    library.getState().invalidateLibraryUpdate(draftId, revision)
  },
  markDraftFailed,
  async loadDiscardDraft() {
    const { discardLibraryDraft } =
      await import('@/modules/resume/flows/delete-library-resumes')

    return discardLibraryDraft
  },
})

export default useJdVariantStore
