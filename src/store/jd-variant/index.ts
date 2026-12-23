import type { JdVariantStore, VariantPorts } from './types'
import { create } from 'zustand'
import {
  createAbortTask,
  createClearTask,
  createDiscardTask,
  createStartGenerate,
  createTaskState,
} from './generate'

export const createVariantStore = (ports: VariantPorts) =>
  create<JdVariantStore>()((set, get) => {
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
