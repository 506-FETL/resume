import type { JdVariantStore, VariantPorts } from './types'
import { create } from 'zustand'
import {
  createAbortTask,
  createClearTask,
  createDiscardTask,
  createStartGenerate,
} from './generate'

export const createVariantStore = (ports: VariantPorts) =>
  create<JdVariantStore>()((set, get) => ({
    tasks: {},
    startGenerate: createStartGenerate(set, get, ports),
    abortTask: createAbortTask(set, get),
    discardTask: createDiscardTask(set, get),
    clearTask: createClearTask(set, get),
  }))

export type { JdVariantStore, VariantTask } from './types'

export { makeIdleTask } from './types'
