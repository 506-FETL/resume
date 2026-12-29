import { browserResumePersistence } from '@/modules/resume/creation/template/browser-persistence'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import useUserStore from '@/modules/identity/store'
import { prepareTemplateResume } from '../template/prepare'
import { persistPreparedResume } from '../template/persist'
import type {
  CreateTemplateResumeInput,
  CreationIdentity,
  PreviewedCreationResources,
} from '../contracts/creation'
import { create } from 'zustand'
import { createResume, type CreationOutcome } from '../application/submit'

function getOwnerId() {
  return useUserStore.getState().currentUser?.id ?? null
}

interface CreationState {
  status: 'idle' | 'preparing' | 'saving'
  submit: (
    input: CreateTemplateResumeInput,
    preview: PreviewedCreationResources | undefined,
    current: () => boolean,
  ) => Promise<CreationOutcome>
}

// 这里只共享首次提交的在途请求。重试由创建用例按草稿进度核实，
// 不在 Store 保留可再次插入的快照或重放入口。
let pending: {
  identity: CreationIdentity
  result: Promise<CreationOutcome>
} | null = null

export const useResumeCreationStore = create<CreationState>((set) => ({
  status: 'idle',
  submit: (input, preview, current) => {
    const ownerId = getOwnerId()
    const { operationId } = input

    if (!operationId || !current())
      return Promise.resolve({
        status: 'not-written',
        reason: new Error('创建目标已改变，请重新确认'),
      })

    if (pending) {
      if (
        pending.identity.ownerId === ownerId &&
        pending.identity.operationId === operationId
      )
        return pending.result

      return Promise.resolve({
        status: 'not-written',
        reason: new Error('上一份简历仍在保存，请稍后重试'),
      })
    }

    const identity = { operationId, ownerId }
    const isCurrent = () => current() && getOwnerId() === ownerId

    set({ status: 'preparing' })

    const result = createResume({
      isCurrent,
      prepare: () =>
        prepareTemplateResume(
          structuredClone(input),
          resumeTemplateSource,
          identity,
          preview,
        ),
      persist: (prepared) => {
        set({ status: 'saving' })

        return persistPreparedResume(
          prepared,
          browserResumePersistence,
          isCurrent,
        )
      },
    }).finally(() => {
      pending = null
      set({ status: 'idle' })
    })

    pending = { identity, result }

    return result
  },
}))
