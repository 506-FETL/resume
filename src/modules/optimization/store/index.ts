import library from '@/modules/resume/library/store'

import type { JdVariantStore, VariantPorts } from './types'
import { create } from 'zustand'
import {
  createAbortTask,
  createClearTask,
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
  onDraftWritten() {
    library.getState().invalidateLibrary()
  },
}

const useJdVariantStore = create<JdVariantStore>()((set) => {
  const state = createTaskState(set, ports)

  return {
    tasks: {},
    startGenerate: createStartGenerate(state),
    abortTask: createAbortTask(state),
    clearTask: createClearTask(state),
  }
})

export type { JdVariantStore, VariantTask } from './types'

export { makeIdleTask } from './types'

export default useJdVariantStore
