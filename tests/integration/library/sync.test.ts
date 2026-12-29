// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import {
  db as supabase,
  result,
  resolveRequest,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import {
  binding,
  database,
  seed,
  session,
  toast,
  transaction,
  upload,
  verifyTarget,
} from '@/modules/resume/adapters/indexeddb/__SPEC__/memory-database'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import user, { type SupabaseUser } from '@/store/user'
import { TransferConflict } from '@/modules/resume/domain/transfer'
import type { TransferInsertStage } from '@/modules/resume/contracts/offline-record'
import {
  updatePreparation,
  findPreparation,
} from '@/modules/optimization/adapters/preparation/storage'
import { deferred } from '../../support/vitest/deferred'

const cloud = vi.hoisted(() => vi.fn())

vi.mock('@/modules/resume/adapters/supabase/catalog/sync', () => ({
  getAllResumesFromUser: cloud,
}))

const page = vi.fn()
const subscribe = vi.fn()
const unsubscribe = vi.fn()

let online: {
  resume_id: string
  created_at: string
  updated_at: string
  isOffline: boolean
}[] = []

vi.doMock('@/modules/resume/adapters/supabase/library-events', () => ({
  subscribeToResumeConfigUpdates: subscribe,
}))

// 内存库只提供云端摘要。为真实的分页缓存补上分页及计数读取。
vi.doMock('@/modules/resume/adapters/supabase/catalog/library', () => ({
  getResumeLibraryPage: page,
  getResumeLibraryCounts: async () => ({
    all: online.length,
    roots: online.length,
    variants: 0,
    readyVariants: 0,
    pending: 0,
  }),
}))

const { default: store } = await import('@/store/resume-library')

const { syncResumes } =
  await import('@/modules/resume/flows/offline-transfer/sync')

const { default: current } = await import('@/store/resume/current')
const { preparationDatabase } = await import('@/lib/data/preparation-database')

const { prepareOfflineTransfer } =
  await import('@/modules/optimization/adapters/preparation/offline-transfer')

const { default: form } = await import('@/store/resume/form')

const { uploadOfflineResumeToCloud } = await vi.importActual<
  typeof import('@/modules/resume/adapters/supabase/form')
>('@/modules/resume/adapters/supabase/form')

const snapshot = buildResumeSnapshot({ templateBinding: binding })
const state = store.getState

const login = (id: string) =>
  user.getState().setCurrentUser({ id } as SupabaseUser)

const id = 'local-a'
const local = () => database.get('resumes', id)
const candidates = () => state().offlineResumes.map((item) => item.resume_id)

beforeEach(async () => {
  login('u')
  seed(id, { data: snapshot })
  cloud.mockResolvedValue([])
  online = []
  page.mockImplementation(async () => online)
  subscribe.mockResolvedValue(unsubscribe)
  store.setState({ showSyncDialog: true })
  await state().loadLibraryOfflineOptions()
  expect(candidates()).toEqual([id])
})

afterEach(() => {
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
  localStorage.clear()
  vi.unstubAllGlobals()
})

test.each(['仅旧键', '两键相同', '两键不同'])(
  '编辑自我评价后保存、重开再同步，仅替换本次确定的旧值（%s）',
  async (mode) => {
    const { self_evaluation: evaluation, ...rest } = snapshot
    const legacy = { ...evaluation, content: '甲' }
    const initial = mode === '两键不同' ? '初始分歧' : legacy.content

    const data = {
      ...rest,
      selfEvaluation: legacy,
      ...(mode === '仅旧键' ? {} : { self_evaluation: { content: initial } }),
    }

    seed(id, { data })

    try {
      await form.getState().loadResumeData(id)
      expect(form.getState().self_evaluation.content).toBe(initial)
      form.getState().updateForm('self_evaluation', { content: '乙' })
      await form.getState().flushPendingChanges()
      expect(form.getState().pendingChanges).toBe(false)
      form.getState().cleanup()
      await form.getState().loadResumeData(id)
      expect(form.getState().self_evaluation.content).toBe('乙')
    } finally {
      form.getState().cleanup()
    }

    await syncResumes([id])

    if (mode === '两键不同') {
      expect(upload).not.toHaveBeenCalled()

      expect(await local()).toMatchObject({
        data: { selfEvaluation: legacy, self_evaluation: { content: '乙' } },
      })

      return
    }

    expect(upload).toHaveBeenCalledOnce()

    expect(upload.mock.calls[0][0]).toMatchObject({
      self_evaluation: { content: '乙' },
    })

    expect(upload.mock.calls[0][0]).not.toHaveProperty('selfEvaluation')
    expect(await local()).toBeUndefined()
  },
)

test.each(['打开编辑器', '切号后切回'])(
  '发送标记落盘后%s，首次无插入，主动重试仍可使用同一编号',
  async (mode) => {
    result(null)

    upload.mockImplementationOnce((body, info, type, options) =>
      uploadOfflineResumeToCloud(body, info, type, {
        ...options,
        async recordInsert(stage: TransferInsertStage) {
          await options.recordInsert(stage)

          if (stage !== 'sending') return
          if (mode === '打开编辑器') await form.getState().loadResumeData(id)
          else {
            login('v')
            login('u')
          }
        },
      }),
    )

    try {
      const issues = await syncResumes([id])

      expect(supabase.insert).not.toHaveBeenCalled()
      expect(await local()).toBeDefined()

      if (mode === '打开编辑器') {
        expect(form.getState().currentResumeId).toBe(id)
        expect(issues?.get(id)).toBe('简历未能上传')
      }
    } finally {
      form.getState().cleanup()
    }

    const { resumeId } = upload.mock.calls[0][3]

    result(null)
    result({ resume_id: resumeId })
    upload.mockImplementationOnce(uploadOfflineResumeToCloud)
    await syncResumes([id])

    expect(supabase.insert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ resume_id: resumeId, user_id: 'u' }),
    )

    expect(await local()).toBeUndefined()
  },
)

test.each([400, 401, 403, 409, 504, 0])(
  '插入返回 %s，主动重试仅对明确未写入的拒绝重发原编号',
  async (status) => {
    result(null)

    resolveRequest.mockReturnValueOnce({
      status,
      data: null,
      error: new Error('请求失败'),
    })

    resolveRequest.mockReturnValue({
      data: null,
      error:
        status === 401 || status === 403 ? new Error('查询也被拒绝') : null,
    })

    upload.mockImplementation(uploadOfflineResumeToCloud)

    const first = await syncResumes([id])
    const { resumeId } = upload.mock.calls[0][3]

    expect(supabase.insert).toHaveBeenCalledOnce()
    expect(await local()).toBeDefined()
    result(null)
    result({ resume_id: resumeId })

    const retry = await syncResumes([id])

    if (status === 400 || status === 401 || status === 403) {
      expect(first?.get(id)).toBe('简历未能上传')
      expect(supabase.insert).toHaveBeenCalledTimes(2)
      expect(supabase.insert.mock.calls[1][0].resume_id).toBe(resumeId)
      expect(await local()).toBeUndefined()
    } else {
      expect(first?.get(id)).toContain('待核实')
      expect(retry?.get(id)).toContain('未找到云端简历')

      expect(toast.warning).toHaveBeenLastCalledWith(
        expect.stringContaining('未找到云端简历'),
      )

      expect(cloud).toHaveBeenCalledOnce()
      expect(supabase.insert).toHaveBeenCalledOnce()
      expect(await local()).toBeDefined()
    }
  },
)

test.each([
  [400, '返回断网错误'],
  [400, '抛出断网异常'],
  [409, '返回断网错误'],
  [504, '返回断网错误'],
  [0, '返回断网错误'],
] as const)(
  '插入返回 %s 后复查%s，仅明确拒绝可在恢复后查空并重发原编号',
  async (status, failure) => {
    result(null)

    resolveRequest.mockReturnValueOnce({
      status,
      data: null,
      error: new Error('插入失败'),
    })

    if (failure === '抛出断网异常')
      resolveRequest.mockRejectedValueOnce(new Error('断网'))
    else
      resolveRequest.mockReturnValueOnce({
        status: 0,
        data: null,
        error: { message: '断网' },
      })

    upload.mockImplementation(uploadOfflineResumeToCloud)
    await syncResumes([id])

    const { resumeId } = upload.mock.calls[0][3]

    expect(await local()).toBeDefined()
    expect(supabase.insert).toHaveBeenCalledOnce()

    result(null)
    result({ resume_id: resumeId })
    await syncResumes([id])
    expect(supabase.maybeSingle).toHaveBeenCalledTimes(3)
    expect(upload.mock.calls[1][3].resumeId).toBe(resumeId)

    if (status === 400) {
      expect(supabase.insert).toHaveBeenCalledTimes(2)
      expect(supabase.insert.mock.calls[1][0].resume_id).toBe(resumeId)
      expect(await local()).toBeUndefined()
    } else {
      expect(supabase.insert).toHaveBeenCalledOnce()
      expect(await local()).toBeDefined()
    }
  },
)

test.each([
  [400, false],
  [409, false],
  [400, true],
] as const)(
  '插入返回 %s 查到同编号不同正文后目标消失也不能补建（首次复查断网 %s）',
  async (status, interrupted) => {
    result(null)

    resolveRequest.mockReturnValueOnce({
      status,
      data: null,
      error: new Error('拒绝'),
    })

    upload.mockImplementation(uploadOfflineResumeToCloud)

    if (interrupted) {
      resolveRequest.mockRejectedValueOnce(new Error('断网'))
      await syncResumes([id])
    }

    resolveRequest.mockImplementationOnce(() => ({
      data: {
        ...supabase.insert.mock.calls[0][0],
        self_evaluation: { content: '另一份' },
      },
      error: null,
    }))

    const conflict = await syncResumes([id])

    expect(conflict?.get(id)).toContain('内容不同')
    result(null)

    const missing = await syncResumes([id])

    expect(missing?.get(id)).toContain('未找到云端简历')
    expect(await local()).toBeDefined()
    expect(supabase.insert).toHaveBeenCalledOnce()
  },
)

test('另一窗口及上一轮请求的拒绝均不能解除当前尝试的插入限制', async () => {
  const first = await prepareOfflineTransfer(id, 'u')
  const parallel = await prepareOfflineTransfer(id, 'u')

  await first.recordInsert('sending')
  await expect(parallel.recordInsert('sending')).rejects.toThrow()
  await parallel.recordInsert('rejected')
  expect((await prepareOfflineTransfer(id, 'u')).requireExisting).toBe(true)
  await first.recordInsert('rejected')

  const next = await prepareOfflineTransfer(id, 'u')

  expect(next.requireExisting).toBe(false)
  await next.recordInsert('sending')
  await first.recordInsert('rejected')
  expect((await prepareOfflineTransfer(id, 'u')).requireExisting).toBe(true)
})

test.each(['正常', '第二份失败', '改选其他稿', '切号后切回'])(
  '第二份暂停时重载已指向第一份的云端目标，整批结束仍尊重用户选择（%s）',
  async (mode) => {
    seed('local-b', { data: snapshot })

    const firstRow = {
      resume_id: id,
      type: 'default' as const,
      display_name: '甲',
      created_at: '2026-12-27',
      isOffline: true,
    }

    const secondRow = {
      ...firstRow,
      resume_id: 'local-b',
      display_name: '乙',
      parent_resume_id: id,
    }

    const visible = mode === '第二份失败' ? [secondRow] : [firstRow, secondRow]

    store.setState({
      libraryItems: visible,
      libraryOptions: visible,
      libraryParents: mode === '第二份失败' ? {} : { [id]: firstRow },
      libraryPreviousParents: { [id]: firstRow },
    })

    current.getState().setCurrentResume(id, 'default')

    const hold = deferred<{ resume_id: string }>()

    upload.mockImplementationOnce(
      async (_data, _info, _type, { resumeId }) => ({ resume_id: resumeId }),
    )

    upload.mockReturnValueOnce(hold.promise)

    const pending = syncResumes([id, 'local-b'])

    try {
      await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(2))

      const first = upload.mock.calls[0][3].resumeId
      const second = upload.mock.calls[1][3].resumeId

      expect(await local()).toBeUndefined()
      expect(cloud).not.toHaveBeenCalled()
      expect(state().libraryItems).toEqual([secondRow])
      expect(state().libraryOptions).toEqual([secondRow])
      expect(state().libraryParents[id]).toBeNull()
      expect(state().libraryPreviousParents[id]).toBeUndefined()
      expect(current.getState().resumeId).toBe(first)
      await current.persist.rehydrate()
      expect(current.getState().resumeId).toBe(first)

      if (mode === '改选其他稿')
        current.getState().setCurrentResume('local-other', 'default')
      if (mode === '切号后切回') {
        login('v')
        login('u')
      }

      if (mode === '第二份失败') hold.reject(Error('拒绝上传'))
      else hold.resolve({ resume_id: second })

      await pending
      await current.persist.rehydrate()

      expect(current.getState().resumeId).toBe(
        mode === '改选其他稿' ? 'local-other' : first,
      )

      expect(cloud).toHaveBeenCalledTimes(mode === '切号后切回' ? 0 : 1)
    } finally {
      hold.resolve({ resume_id: 'cancelled' })
      await pending
      current.getState().clearCurrentResume()
    }
  },
)

test.each(['v', 'u'])(
  '点击后首次会话迟到，切号至 v 再停在 %s，旧任务不预留、不上传、不清理',
  async (owner) => {
    const read = deferred<{ id: string }>()

    session.mockReturnValueOnce(read.promise)

    const pending = syncResumes([id])

    await vi.waitFor(() => expect(session).toHaveBeenCalledOnce())
    login('v')

    if (owner === 'u') login('u')

    session.mockResolvedValue({ id: owner })
    read.resolve({ id: owner })
    await pending

    expect(upload).not.toHaveBeenCalled()
    expect(await database.count('drafts')).toBe(0)
    expect(await local()).toBeDefined()
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(state()).toMatchObject({ isSyncing: false, showSyncDialog: false })
  },
)

test('会话已先变更且列表尚未切号，不为错误账号预留或上传', async () => {
  session.mockResolvedValue({ id: 'v' })
  await syncResumes([id])
  expect(upload).not.toHaveBeenCalled()
  expect(await database.count('drafts')).toBe(0)
  expect(await local()).toBeDefined()
  expect(toast.error).toHaveBeenCalledOnce()
  expect(state().isSyncing).toBe(false)
})

test.each([true, false])(
  '别处删除已缓存的候选，重新核对摘要且不上传（分页 %s）',
  async (libraryActive) => {
    store.setState({ libraryActive })
    await database.delete('resumes', id)
    seed('local-new', { data: snapshot })

    await syncResumes([id])
    await state().loadLibraryOfflineOptions()

    expect(candidates()).toEqual(['local-new'])
    expect(page).toHaveBeenCalledTimes(libraryActive ? 1 : 0)
    expect(cloud).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  },
)

test('关闭重开时重复提交不能抢占进行中的同步，普通单删、批删和撤销只处理未同步的稿件', async () => {
  seed('local-b', { data: snapshot })

  const targets = [id, 'local-b'].map((id) => ({ id, revision: '2026-02-01' }))
  const response = deferred<{ resume_id: string }>()

  upload.mockReturnValueOnce(response.promise)

  const selected = [id]
  const pending = syncResumes(selected)

  selected.push('local-b')
  expect(state().syncingIds).toEqual(new Set([id]))
  await vi.waitFor(() => expect(upload).toHaveBeenCalledOnce())

  const { resumeId, expectedOwner } = upload.mock.calls[0][3]

  expect(expectedOwner).toBe('u')
  state().setShowSyncDialog(false)
  state().setShowSyncDialog(true)
  await syncResumes([id])
  expect(state().isSyncing).toBe(true)
  expect(upload).toHaveBeenCalledOnce()
  state().setShowSyncDialog(false)

  const single = await state().deleteResumes([targets[0]])

  expect(single.unavailable).toEqual([id])

  const batch = await state().deleteResumes(targets)

  expect(batch).toMatchObject({ unavailable: [id], removed: ['local-b'] })
  expect(await local()).toBeDefined()
  expect(await database.get('resumes', 'local-b')).toBeUndefined()

  const undo = vi.fn()

  Object.assign(toast, { promise: undo })
  toast.success.mock.calls.at(-1)?.[1].action.onClick()
  expect(undo).toHaveBeenCalledOnce()
  await undo.mock.calls[0][0]
  expect(await database.get('resumes', 'local-b')).toBeDefined()

  response.resolve({ resume_id: resumeId })
  await pending
  expect(upload).toHaveBeenCalledOnce()
  expect(await local()).toBeUndefined()
  expect(await database.get('resumes', 'local-b')).toBeDefined()

  expect(state()).toMatchObject({
    isSyncing: false,
    showSyncDialog: false,
    syncingIds: new Set(),
  })
})

test.each(['v', 'u'])(
  '上传已发出后切号并停在 %s，旧回执不清理原稿或结束新任务',
  async (owner) => {
    const response = deferred<{ resume_id: string }>()

    upload.mockReturnValueOnce(response.promise)

    const pending = syncResumes([id])

    await vi.waitFor(() => expect(upload).toHaveBeenCalledOnce())

    const { resumeId, expectedOwner } = upload.mock.calls[0][3]

    expect(expectedOwner).toBe('u')

    login('v')

    if (owner === 'u') login('u')

    session.mockResolvedValue({ id: owner })
    seed('local-b', { data: snapshot })

    const next = deferred<{ resume_id: string }>()

    upload.mockReturnValueOnce(next.promise)
    state().setShowSyncDialog(true)

    const newer = syncResumes(['local-b'])

    await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(2))
    expect(upload.mock.calls[1][3].expectedOwner).toBe(owner)

    response.resolve({ resume_id: resumeId })
    await pending
    expect(await local()).toBeDefined()

    expect(state()).toMatchObject({
      isSyncing: true,
      showSyncDialog: true,
      syncingIds: new Set(['local-b', upload.mock.calls[1][3].resumeId]),
    })

    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.warning).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(cloud).not.toHaveBeenCalled()

    next.reject(Error('回执丢失'))
    await newer
    expect(state().isSyncing).toBe(false)
    expect(toast.warning).toHaveBeenCalledOnce()
  },
)

test('读取异常不会被当成候选消失，无上传、无刷新且原稿保留', async () => {
  const revision = state().libraryAuxiliaryRevision

  vi.spyOn(database, 'get').mockRejectedValueOnce(Error('读取异常'))

  await syncResumes([id])

  expect(state().libraryAuxiliaryRevision).toBe(revision)
  expect(candidates()).toEqual([id])
  expect(toast.error).toHaveBeenCalledExactlyOnceWith('1 份简历未能上传')
  expect(await local()).toBeDefined()
  expect(upload).not.toHaveBeenCalled()
  expect(cloud).not.toHaveBeenCalled()
})

test.each(['复制检查记录失败', '云端回执丢失', '上传中修改原稿'])(
  '%s后用户主动重试，同一账号只核对原目标，冲突时保留两份内容',
  async (mode) => {
    await updatePreparation(id, 'u', (record) => ({
      ...record,
      sourceText: '检查来源',
    }))

    const remote = new Map<string, string>()

    const latest = {
      ...snapshot,
      basics: { ...snapshot.basics, name: '后来更新' },
    }

    upload.mockImplementation(async (data, _info, _type, { resumeId }) => {
      const content = JSON.stringify(data)

      if (remote.has(resumeId)) {
        if (remote.get(resumeId) !== content) throw new TransferConflict()
      } else {
        remote.set(resumeId, content)

        if (mode === '复制检查记录失败')
          transaction.mockImplementationOnce(() => {
            throw Error('检查记录未写入')
          })
        if (mode === '云端回执丢失') throw Error('断线')
        if (mode === '上传中修改原稿')
          seed(id, { data: latest, updated_at: '2026-03-01' })
      }

      return { resume_id: resumeId }
    })

    cloud.mockImplementation(async () =>
      Array.from(remote.keys(), (resume_id) => ({ resume_id })),
    )

    await syncResumes([id])

    const target = upload.mock.calls[0][3]

    expect(target.expectedOwner).toBe('u')
    expect(upload).toHaveBeenCalledOnce()
    expect(remote.size).toBe(1)
    expect(candidates()).toEqual([id])
    expect(await local()).toBeDefined()
    expect(state().showSyncDialog).toBe(true)

    const lost = mode === '云端回执丢失'

    expect(cloud).toHaveBeenCalledTimes(lost ? 0 : 1)

    expect(toast.warning).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(lost ? '待核实' : '已上传'),
    )

    expect(toast.success).not.toHaveBeenCalled()

    if (mode !== '上传中修改原稿')
      expect(await findPreparation(target.resumeId, 'u')).toBeNull()

    await syncResumes([id])
    expect(upload).toHaveBeenCalledTimes(2)

    expect(upload.mock.calls[1][3]).toMatchObject({
      resumeId: target.resumeId,
      expectedOwner: target.expectedOwner,
    })

    expect(remote.size).toBe(1)
    expect(remote.get(target.resumeId)).toBe(JSON.stringify(snapshot))

    expect(await findPreparation(target.resumeId, 'u')).toMatchObject({
      sourceText: '检查来源',
    })

    expect(cloud).toHaveBeenCalledTimes(lost ? 1 : 2)

    if (mode === '上传中修改原稿') {
      expect(await local()).toMatchObject({ data: latest })
      expect(candidates()).toEqual([id])

      expect(toast.warning).toHaveBeenLastCalledWith(
        expect.stringContaining('内容不同'),
      )

      expect(toast.success).not.toHaveBeenCalled()
    } else {
      expect(await local()).toBeUndefined()
      expect(candidates()).toEqual([])
      expect(toast.success).toHaveBeenCalledOnce()
      expect(state().showSyncDialog).toBe(false)
    }
  },
)

test('上传已确认但另一窗口先删原稿时，仅提示核对，重读后显示云端及真实检查记录', async () => {
  await updatePreparation(id, 'u', (record) => ({
    ...record,
    sourceText: '原检查记录',
  }))

  await state().loadLibraryPage()

  upload.mockImplementationOnce(async (_data, _meta, _type, { resumeId }) => {
    online = [
      {
        resume_id: resumeId,
        created_at: '2026-05-01',
        updated_at: '2026-05-01',
        isOffline: false,
      },
    ]

    await database.delete('resumes', id)

    return { resume_id: resumeId }
  })

  await syncResumes([id])
  await state().loadLibraryOfflineOptions()
  expect(upload).toHaveBeenCalledOnce()
  expect(toast.success).not.toHaveBeenCalled()

  expect(toast.warning).toHaveBeenCalledExactlyOnceWith(
    '1 份已上传，请核对本地副本和检查记录后重试',
  )

  expect(await local()).toBeUndefined()
  expect(candidates()).toEqual([])
  expect(state().libraryItems).toEqual(online)
  expect(state().libraryCounts?.all).toBe(1)
  expect(page).toHaveBeenCalledTimes(2)

  expect(await findPreparation(online[0].resume_id, 'u')).toMatchObject({
    sourceText: '原检查记录',
  })
})

test('上传成功后分页刷新失败保留其他内容，重试仅读列表且不重复上传', async () => {
  seed('local-b', {
    data: snapshot,
    created_at: '2026-04-01',
    updated_at: '2026-04-01',
  })

  await state().invalidateLibrary()
  await state().loadLibraryPage()
  await state().loadLibraryOfflineOptions()

  const visible = () => state().libraryItems.map((item) => item.resume_id)

  expect(visible()).toEqual(['local-b', id])

  page.mockRejectedValueOnce(Error('列表断开'))
  await syncResumes([id])
  expect(state().libraryError).toBe('列表断开')
  expect(visible()).toEqual(['local-b'])
  expect(await local()).toBeUndefined()
  expect(toast.success).toHaveBeenCalledOnce()
  expect(toast.error).not.toHaveBeenCalled()
  expect(page).toHaveBeenCalledTimes(2)
  expect(cloud).not.toHaveBeenCalled()

  const target = upload.mock.calls[0][3].resumeId

  online = [
    {
      resume_id: target,
      created_at: '2026-05-01',
      updated_at: '2026-05-01',
      isOffline: false,
    },
  ]

  await state().refreshLibrary()
  expect(state().libraryError).toBeNull()
  expect(visible()).toEqual([target, 'local-b'])
  expect(state().libraryCounts?.all).toBe(2)
  expect(await database.count('resumes')).toBe(1)
  expect(upload).toHaveBeenCalledOnce()
  expect(page).toHaveBeenCalledTimes(3)
})

test('上传期间收到新增回声，分页只刷新一次，后续同版本更新去重', async () => {
  await state().loadLibraryPage()

  const stop = state().setupRealtimeSubscription()
  const notify = subscribe.mock.calls[0][0]
  const revision = state().libraryAuxiliaryRevision

  upload.mockImplementationOnce(async (_data, _meta, _type, { resumeId }) => {
    const row = {
      resume_id: resumeId,
      created_at: '2026-05-01',
      updated_at: '2026-05-01T00:00:00Z',
      isOffline: false,
    }

    online = [row]
    notify({ eventType: 'INSERT', new: row })

    return { resume_id: resumeId }
  })

  await syncResumes([id])
  expect(state().libraryAuxiliaryRevision).toBe(revision + 1)
  expect(page).toHaveBeenCalledTimes(2)
  expect(state().libraryItems).toEqual(online)
  expect(state().libraryCounts?.all).toBe(1)
  expect(await database.count('resumes')).toBe(0)
  expect(toast.success).toHaveBeenCalledOnce()

  for (const updated_at of ['2026-05-02T00:00:00Z', '2026-05-02 00:00:00+00']) {
    online = [{ ...online[0], updated_at }]
    notify({ eventType: 'UPDATE', new: online[0] })
  }

  await vi.waitFor(() => expect(state().libraryLoading).toBe(false))
  expect(page).toHaveBeenCalledTimes(3)
  expect(upload).toHaveBeenCalledOnce()
  expect(cloud).not.toHaveBeenCalled()
  stop()
  expect(unsubscribe).toHaveBeenCalledOnce()
})

test.each([
  '@/modules/resume/adapters/migration',
  '@/modules/optimization/adapters/transfer-service',
])(
  '加载 %s 失败后保留选项，用户可重试，无提前读取、预留或上传',
  async (entry) => {
    vi.resetModules()
    vi.doMock('@/store/resume-library', () => ({ default: store }))

    vi.doMock(entry, () => {
      throw Error('分包暂不可用')
    })

    const { syncResumes: coldSync } =
      await import('@/modules/resume/flows/offline-transfer/sync')

    try {
      const read = vi.spyOn(database, 'get')

      await coldSync([id])
      expect(read).not.toHaveBeenCalled()
      expect(await database.count('drafts')).toBe(0)

      expect(state()).toMatchObject({
        showSyncDialog: true,
        isSyncing: false,
        syncingIds: new Set(),
      })

      expect(candidates()).toEqual([id])
      expect(session).not.toHaveBeenCalled()
      expect(upload).not.toHaveBeenCalled()
      expect(toast.error).toHaveBeenCalledOnce()
    } finally {
      vi.doUnmock(entry)
      vi.doUnmock('@/store/resume-library')
    }

    await coldSync([id])
    expect(upload).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenCalledOnce()
    expect(await local()).toBeUndefined()
  },
)

test('上传回执等待中关窗，只拒绝删除进行中的云端目标，其他删除照常提交', async () => {
  const remove = vi.fn(async (_owner: string, targets: { id: string }[]) =>
    targets.map(({ id }) => ({ id, status: 'removed' })),
  )

  vi.doMock('@/modules/resume/adapters/supabase/deletion', () => ({
    deleteOwnedResumes: remove,
  }))

  const hold = deferred<{ resume_id: string }>()

  upload.mockReturnValueOnce(hold.promise)

  const pending = syncResumes([id])

  await vi.waitFor(() => expect(upload).toHaveBeenCalledOnce())

  const target = upload.mock.calls[0][3].resumeId

  state().setShowSyncDialog(false)

  const other = '04af7413-4063-4e51-a60c-13045eec0c55'

  const deletion = [target, other].map((id) => ({
    id,
    revision: '2026-01-01',
    impact: {
      revision: 'valid',
      versions: 0,
      shares: 0,
      comments: 0,
      jobs: 0,
      dependent: false,
    },
  }))

  try {
    const single = await state().deleteResumes(deletion.slice(0, 1))
    const mixed = await state().deleteResumes(deletion)

    expect(single.busy).toEqual([target])
    expect(mixed).toMatchObject({ busy: [target], removed: [other] })

    expect(remove).toHaveBeenCalledExactlyOnceWith(
      'u',
      [deletion[1]],
      expect.any(Function),
    )

    expect(state()._localDeletingIds.size).toBe(0)
  } finally {
    hold.resolve({ resume_id: target })
    await pending
    vi.doUnmock('@/modules/resume/adapters/supabase/deletion')
  }

  expect(await local()).toBeUndefined()
  expect(state().syncingIds.size).toBe(0)
})

test('清理失败后新增来源检查记录，不能覆盖目标的撤销或继续清掉来源', async () => {
  seed('local-child', {
    data: snapshot,
    parent_resume_id: id,
    derived_status: 'generating',
  })

  await updatePreparation(id, 'u', (row) => ({ ...row, sourceText: '首次' }))
  await syncResumes([id])

  const target = upload.mock.calls[0][3].resumeId

  expect(await local()).toBeDefined()
  expect((await findPreparation(target, 'u'))?.sourceText).toBe('首次')
  await updatePreparation(id, 'u', (row) => ({ ...row, sourceText: '稍后' }))
  await database.delete('resumes', 'local-child')
  await syncResumes([id])
  expect(await local()).toBeDefined()
  expect((await findPreparation(id, 'u'))?.sourceText).toBe('稍后')
  expect((await findPreparation(target, 'u'))?.sourceText).toBe('首次')
  expect(toast.success).not.toHaveBeenCalled()
})

test('同步成功只把仍指向来源的当前简历改为已核实的云端目标', async () => {
  current.getState().setCurrentResume(id, 'default')

  try {
    await syncResumes([id])
    expect(current.getState().resumeId).toBe(upload.mock.calls[0][3].resumeId)
  } finally {
    current.getState().clearCurrentResume()
  }
})

test('等待云端回执时重新编辑原稿，保留本地和当前选择', async () => {
  const old = form.getState()

  current.getState().setCurrentResume(id, 'default')

  upload.mockImplementationOnce(async (_data, _meta, _type, { resumeId }) => {
    form.setState({ currentResumeId: id, pendingChanges: true })

    return { resume_id: resumeId }
  })

  try {
    await syncResumes([id])
    expect(current.getState().resumeId).toBe(id)
    expect(await local()).toBeDefined()
    expect(toast.success).not.toHaveBeenCalled()
  } finally {
    form.setState(old, true)
    current.getState().clearCurrentResume()
  }
})

test.each([null, 'u'])(
  '等待目标读回时 %s 的检查记录变更，不能清掉原稿或重写目标',
  async (owner) => {
    const record = (sourceText: string) =>
      updatePreparation(id, owner, (r) => ({ ...r, sourceText }))

    await record('同步前')
    verifyTarget.mockImplementationOnce(() => record('后来补充'))
    await syncResumes([id])

    const target = upload.mock.calls[0][3].resumeId

    expect((await findPreparation(target, 'u'))?.sourceText).toBe('同步前')
    expect(await local()).toBeDefined()
    expect(toast.success).not.toHaveBeenCalled()

    await updatePreparation(target, 'u', (r) => ({
      ...r,
      sourceText: '目标手动修改',
    }))

    await syncResumes([id])
    expect(upload.mock.calls[1][3].resumeId).toBe(target)

    expect((await findPreparation(target, 'u'))?.sourceText).toBe(
      '目标手动修改',
    )

    expect((await findPreparation(id, owner))?.sourceText).toBe('后来补充')
    expect(await local()).toBeDefined()
    expect(toast.success).not.toHaveBeenCalled()
  },
)

test('上传回读时改选另一份简历，不改变新的当前选择', async () => {
  current.getState().setCurrentResume(id, 'default')

  try {
    verifyTarget.mockImplementationOnce(() =>
      current.getState().setCurrentResume('other', 'default'),
    )

    await syncResumes([id])
    expect(current.getState().resumeId).toBe('other')
    expect(await local()).toBeUndefined()
  } finally {
    current.getState().clearCurrentResume()
  }
})

test('另一窗口已改选时，完成同步不会改写共享的当前简历', async () => {
  current.getState().setCurrentResume(id, 'default')

  try {
    verifyTarget.mockImplementationOnce(() =>
      localStorage.setItem(
        'current-resume-storage',
        JSON.stringify({
          version: 1,
          state: { resumeId: 'another', resumeType: 'default' },
        }),
      ),
    )

    await syncResumes([id])

    expect(current.getState().resumeId).toBe('another')

    expect(
      JSON.parse(localStorage.getItem('current-resume-storage')!).state
        .resumeId,
    ).toBe('another')
  } finally {
    current.getState().clearCurrentResume()
  }
})

test('本页仍选乙，另一窗口已选甲，仅替换共享记录中的甲且重载可读', async () => {
  current.getState().setCurrentResume('local-b', 'simple')

  try {
    verifyTarget.mockImplementationOnce(() =>
      localStorage.setItem(
        'current-resume-storage',
        JSON.stringify({
          version: 1,
          state: { resumeId: id, resumeType: 'default' },
        }),
      ),
    )

    await syncResumes([id])
    expect(await local()).toBeUndefined()

    expect(current.getState()).toMatchObject({
      resumeId: 'local-b',
      resumeType: 'simple',
    })

    await current.persist.rehydrate()

    expect(current.getState()).toMatchObject({
      resumeId: upload.mock.calls[0][3].resumeId,
      resumeType: 'default',
    })
  } finally {
    current.getState().clearCurrentResume()
  }
})

test('丢弃本地失败草稿已经发出时，不再启动同步', async () => {
  store.setState({ _localDeletingIds: new Set([id]) })
  await syncResumes([id])
  expect(upload).not.toHaveBeenCalled()
  expect(await local()).toBeDefined()
})

test('旧窗口写入检查记录但没有版本号，重试不能静默清理来源', async () => {
  const db = await preparationDatabase()

  await updatePreparation(id, null, (r) => ({ ...r, sourceText: '初稿' }))
  verifyTarget.mockRejectedValueOnce(Error('断网'))
  await syncResumes([id])
  expect(await local()).toBeDefined()

  await db.put(
    'records',
    { sourceText: '更新源记录', evidence: [], resolutions: {} },
    'guest:' + id,
  )

  await syncResumes([id])
  expect(await local()).toBeDefined()
  expect(toast.success).not.toHaveBeenCalled()
})

test('首次发出后回执未知的预留只允许核对原 ID，明确拒绝后才可再次插入', async () => {
  const first = await prepareOfflineTransfer(id, 'u')

  expect(first.requireExisting).toBe(false)
  await first.recordInsert('sending')

  const retry = await prepareOfflineTransfer(id, 'u')

  expect(retry.targetId).toBe(first.targetId)
  expect(retry.requireExisting).toBe(true)
  await expect(retry.recordInsert('sending')).rejects.toThrow()
  await first.recordInsert('rejected')

  const known = await prepareOfflineTransfer(id, 'u')

  expect(known.requireExisting).toBe(false)
  await known.recordInsert('sending')
  await known.markConfirmed()
  await known.recordInsert('rejected')
  expect((await prepareOfflineTransfer(id, 'u')).requireExisting).toBe(true)
})

test.each(['string', 'id', 'copied'])(
  '兼容旧预留 %s，原目标缺失时不能自动重建',
  async (version) => {
    const original = crypto.randomUUID()
    const db = await preparationDatabase()

    await db.put(
      'drafts',
      version === 'string'
        ? original
        : { targetId: original, copied: version === 'copied' },
      'migration:account:u:' + id,
    )

    upload.mockRejectedValueOnce(new TransferConflict())
    await syncResumes([id])

    expect(upload.mock.calls[0][3]).toMatchObject({
      resumeId: original,
      requireExisting: true,
    })

    expect(await local()).toBeDefined()
  },
)
