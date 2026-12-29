import library from '@/modules/resume/library/store'
import { markDraftFailed } from '@/modules/optimization/adapters/lineage-service'

import type { JdVariantStore, VariantPorts } from './types'
import { create } from 'zustand'
import {
  createAbortTask,
  createClearTask,
  createDiscardTask,
  createStartGenerate,
  createTaskState,
} from './generate'

const ports: VariantPorts = {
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
}

const useJdVariantStore = create<JdVariantStore>()((set, get) => {
  const state = createTaskState(set, get, ports)

  return {
    tasks: {},
    startGenerate: createStartGenerate(state),
    abortTask: createAbortTask(state),
    discardTask: createDiscardTask(state),
    clearTask: createClearTask(state),
  }
})

export type { JdVariantStore, VariantTask } from './types'

export { makeIdleTask } from './types'

export default useJdVariantStore
