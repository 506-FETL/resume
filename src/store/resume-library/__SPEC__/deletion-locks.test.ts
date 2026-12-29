// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { deferred } from '../../../../tests/support/vitest/deferred'
import store from '../state'
import { isDeletingResume } from '../actions/delete-resumes'
import variants, { makeIdleTask } from '@/modules/optimization/flows/variants'
import { syncResumes } from '@/modules/resume/flows/offline-transfer/sync'
import { discardLibraryDraft } from '@/modules/resume/flows/delete-library-resumes'

const api = vi.hoisted(() => ({
  remove: vi.fn(),
  local: vi.fn(),
  migrate: vi.fn(),
  prepare: vi.fn(),
  discardLocal: vi.fn(),
  discardCloud: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/migration', () => ({
  syncOfflineResumesToCloud: api.migrate,
}))

vi.mock('@/modules/optimization/adapters/transfer-service', () => ({
  prepareTransferTarget: api.prepare,
}))

vi.mock('@/modules/resume/adapters/supabase/deletion', () => ({
  deleteOwnedResumes: api.remove,
}))

vi.mock('@/modules/resume/adapters/indexeddb/mutations', () => ({
  deleteOfflineResumes: api.local,
}))

vi.mock('@/modules/resume/adapters/supabase/cloud-drafts', () => ({
  deleteDraftVariant: api.discardCloud,
}))

vi.mock('@/modules/resume/adapters/indexeddb/variants', () => ({
  deleteOfflineDraftVariant: api.discardLocal,
}))

async function expectBlockedSync() {
  const upload = vi.fn()

  api.prepare.mockResolvedValue({ targetId: 'cloud' })

  api.migrate.mockImplementation(async (_read, prepare) => {
    const target = await prepare({ resume_id: 'local-a' }, 'a')

    upload(target)
  })

  await syncResumes(['local-a'])
  expect(api.migrate).toHaveBeenCalledOnce()
  await expect(api.migrate.mock.results[0].value).rejects.toThrow('正在删除')
  expect(upload).not.toHaveBeenCalled()
  expect(state().syncingIds.size).toBe(0)
}

const state = store.getState
const busy = () => state()._localDeletingIds

const impact = {
  revision: '1',
  versions: 0,
  comments: 0,
  shares: 0,
  jobs: 0,
  dependent: false,
}

const removal = (id: string) => ({ id, revision: '1', impact })

const draft = (draftId: string) => ({
  draftId,
  parentResumeId: 'parent',
  revision: '1',
  status: 'failed' as const,
})

beforeEach(() => {
  vi.resetAllMocks()

  store.setState({
    libraryAccountId: 'a',
    invalidateLibrary: vi.fn(async () => {}),
  })
})

afterEach(() => {
  store.setState(store.getInitialState(), true)
  variants.setState({ tasks: {} })
})

test.each(['local-a', 'cloud'])(
  '同步先占用 %s 时，进度窗口和失败草稿都不能删除来源或目标',
  async (id) => {
    store.setState({ syncingIds: new Set([id]) })

    const target = draft(id)

    variants.setState({
      tasks: {
        parent: {
          ...makeIdleTask('parent'),
          phase: 'error',
          draftResumeId: id,
          draftRevision: target,
        },
      },
    })

    await expect(variants.getState().discardTask('parent')).rejects.toThrow(
      '正在更新',
    )

    expect(variants.getState().tasks.parent.draftResumeId).toBe(id)
    await expect(discardLibraryDraft(target)).rejects.toThrow('正在更新')
    expect(api.discardLocal).not.toHaveBeenCalled()
    expect(api.discardCloud).not.toHaveBeenCalled()
    expect(busy().size).toBe(0)
  },
)

test.each(['local-a', 'cloud'])(
  '丢弃 %s 先发出时，阻止重复丢弃、普通删除和同步，失败后可重试',
  async (id) => {
    const gate = deferred<void>()
    const discard = id === 'cloud' ? api.discardCloud : api.discardLocal

    discard.mockReturnValueOnce(gate.promise)

    const target = draft(id)
    const first = discardLibraryDraft(target)

    try {
      await vi.waitFor(() => expect(discard).toHaveBeenCalledOnce())
      expect(busy().has(id)).toBe(true)
      expect(isDeletingResume(id, 'a')).toBe(true)
      await expectBlockedSync()
      await expect(discardLibraryDraft(target)).rejects.toThrow('正在更新')

      const result = await state().deleteResumes([removal(id)])

      expect(result.busy).toEqual([id])
      expect(api.local).not.toHaveBeenCalled()
      expect(api.remove).not.toHaveBeenCalled()
    } finally {
      gate.reject(Error('写入失败'))
      await expect(first).rejects.toThrow('写入失败')
    }

    expect(busy().size).toBe(0)
    expect(isDeletingResume(id, 'a')).toBe(false)
    await discardLibraryDraft(target)
    expect(discard).toHaveBeenCalledTimes(2)
  },
)

test.each(['local-a', 'cloud'])(
  '普通删除 %s 发出后换号再切回，不丢在途占用，也不放掉新代次的其他锁',
  async (id) => {
    const send = id === 'cloud' ? api.remove : api.local
    const gate = deferred<unknown[]>()

    send.mockReturnValueOnce(gate.promise)

    const first = state().deleteResumes([removal(id)])

    try {
      await vi.waitFor(() => expect(send).toHaveBeenCalledOnce())
      state().resetLibraryAccount('b')
      expect(isDeletingResume(id, 'b')).toBe(id === 'local-a')
      state().resetLibraryAccount('a')
      expect(isDeletingResume(id, 'a')).toBe(true)
      await expectBlockedSync()
      await expect(discardLibraryDraft(draft(id))).rejects.toThrow('正在更新')
      expect((await state().deleteResumes([removal(id)])).busy).toEqual([id])
      expect(send).toHaveBeenCalledOnce()
      store.setState({ _localDeletingIds: new Set([id, 'other']) })
    } finally {
      gate.resolve([{ id, status: 'removed' }])
      await first
    }

    expect(isDeletingResume(id, 'a')).toBe(false)
    expect(busy()).toEqual(new Set([id, 'other']))
  },
)
