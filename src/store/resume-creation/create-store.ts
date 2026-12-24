import type {
  CreatedTemplateResume,
  CreateTemplateResumeInput,
  CreationIdentity,
  PreparedResumeCreation,
  PreviewedCreationResources,
  ResumeCreationPersistence,
} from '@/modules/creation/contracts/creation'
import type { TemplateSource } from '@/modules/template/contracts/source'
import { create } from 'zustand'
import {
  createResume,
  type CreationOutcome,
} from '@/modules/creation/application/submit'

interface CreationState {
  status: 'idle' | 'preparing' | 'saving'
  submit: (
    input: CreateTemplateResumeInput,
    preview: PreviewedCreationResources | undefined,
    current: () => boolean,
  ) => Promise<CreationOutcome>
}

export function createResumeCreationStore(dependencies: {
  prepareTemplateResume: (
    input: CreateTemplateResumeInput,
    source: TemplateSource,
    identity: CreationIdentity,
    preview?: PreviewedCreationResources,
  ) => Promise<PreparedResumeCreation>
  persistPreparedResume: (
    prepared: PreparedResumeCreation,
    persistence: ResumeCreationPersistence,
    isCurrent: () => boolean,
  ) => Promise<CreatedTemplateResume>
  source: TemplateSource
  persistence: ResumeCreationPersistence
  getOwnerId: () => string | null
}) {
  // 这里只共享首次提交的在途请求。重试由创建用例按草稿进度核实，
  // 不在 Store 保留可再次插入的快照或重放入口。
  let pending: {
    identity: CreationIdentity
    result: Promise<CreationOutcome>
  } | null = null

  return create<CreationState>((set) => ({
    status: 'idle',
    submit: (input, preview, current) => {
      const ownerId = dependencies.getOwnerId()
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
      const isCurrent = () => current() && dependencies.getOwnerId() === ownerId

      set({ status: 'preparing' })

      const result = createResume({
        isCurrent,
        prepare: () =>
          dependencies.prepareTemplateResume(
            structuredClone(input),
            dependencies.source,
            identity,
            preview,
          ),
        persist: (prepared) => {
          set({ status: 'saving' })

          return dependencies.persistPreparedResume(
            prepared,
            dependencies.persistence,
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
}
