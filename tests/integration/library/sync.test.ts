// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import {
  db as supabase,
  resolveRequest,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import {
  binding,
  database,
  seed,
  session,
  toast,
  upload,
} from '@/modules/resume/adapters/indexeddb/__SPEC__/memory-database'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import user, { type SupabaseUser } from '@/modules/identity/store'
import {
  updatePreparation,
  findPreparation,
} from '@/modules/optimization/adapters/preparation/storage'
import { deferred } from '../../support/vitest/deferred'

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

const { default: store } = await import('@/modules/resume/library/store')

const { syncResumes } =
  await import('@/modules/resume/flows/offline-transfer/sync')

const { default: current } = await import('@/modules/resume/store/current')
const { default: form } = await import('@/modules/resume/store/form')

const { uploadOfflineResumeToCloud } = await vi.importActual<
  typeof import('@/modules/resume/adapters/supabase/form')
>('@/modules/resume/adapters/supabase/form')

const snapshot = buildResumeSnapshot({ templateBinding: binding })
const state = store.getState

const { libraryQuery, libraryCountsQuery, offlineOptionsQuery } =
  await import('@/modules/resume/library/store/library/queries')

const { subscribeToLibrary } =
  await import('@/modules/resume/library/store/library/subscription')

const { workspaceQueryClient: client } = await import('@/lib/data/query-client')

const { InfiniteQueryObserver, QueryObserver } =
  await import('@tanstack/react-query')

const list = libraryQuery('u')
const totals = libraryCountsQuery('u')
const stops: Array<() => void> = []

const visibleRows = () =>
  client.getQueryData(list.queryKey)?.pages[0].items ?? []

const libraryState = () => client.getQueryState(list.queryKey)
const counts = () => client.getQueryData(totals.queryKey)

async function openLibrary() {
  await Promise.all([
    client.fetchInfiniteQuery(list),
    client.fetchQuery(totals),
  ])

  stops.push(
    new InfiniteQueryObserver(client, list).subscribe(() => {}),
    new QueryObserver(client, totals).subscribe(() => {}),
  )
}

const login = (id: string) =>
  user.getState().setCurrentUser({ id } as SupabaseUser)

const id = 'local-a'
const local = () => database.get('resumes', id)

const candidates = () =>
  (client.getQueryData(offlineOptionsQuery.queryKey) ?? []).map(
    (item) => item.resume_id,
  )

beforeEach(async () => {
  login('u')
  seed(id, { data: snapshot })
  online = []
  page.mockImplementation(async () => online)
  subscribe.mockResolvedValue(unsubscribe)
  store.setState({ showSyncDialog: true })
  await client.fetchQuery(offlineOptionsQuery)
  expect(candidates()).toEqual([id])
})

afterEach(() => {
  stops.splice(0).forEach((stop) => stop())
  client.clear()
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

test('首次同步只请求一次插入，不预读云端正文', async () => {
  upload.mockImplementationOnce(uploadOfflineResumeToCloud)

  resolveRequest.mockImplementationOnce(() => ({
    error: null,
    data: {
      resume_id: supabase.insert.mock.calls[0][0].resume_id,
      updated_at: 'revision',
    },
  }))

  await syncResumes([id])
  expect(await local()).toBeUndefined()
  expect(supabase.insert).toHaveBeenCalledOnce()
  expect(supabase.maybeSingle).not.toHaveBeenCalled()
})

test('断网保留来源，未修改时用同一编号重试', async () => {
  upload.mockRejectedValueOnce(new Error('断网'))
  await syncResumes([id])
  expect(await local()).toBeDefined()
  await syncResumes([id])

  expect(upload.mock.calls[1][3].resumeId).toBe(
    upload.mock.calls[0][3].resumeId,
  )

  expect(await local()).toBeUndefined()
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

    client.setQueryData(list.queryKey, {
      pages: [{ items: visible, next: { cloud: null, local: null, rest: [] } }],
      pageParams: [list.initialPageParam],
    })

    client.setQueryData(offlineOptionsQuery.queryKey, visible)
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
      expect(page).not.toHaveBeenCalled()
      expect(visibleRows()).toEqual([secondRow])
      expect(candidates()).toEqual(['local-b'])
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

      expect(page).not.toHaveBeenCalled()
    } finally {
      hold.resolve({ resume_id: 'cancelled' })
      await pending
      current.getState().clearCurrentResume()
    }
  },
)

test('核对会话期间切号，旧任务不预留、不上传、不清理', async () => {
  const owner = 'v'
  const read = deferred<{ id: string }>()

  session.mockReturnValueOnce(read.promise)

  const pending = syncResumes([id])

  await vi.waitFor(() => expect(session).toHaveBeenCalledOnce())
  login('v')

  session.mockResolvedValue({ id: owner })
  read.resolve({ id: owner })
  await pending

  expect(upload).not.toHaveBeenCalled()
  expect(await database.count('drafts')).toBe(0)
  expect(await local()).toBeDefined()
  expect(toast.success).not.toHaveBeenCalled()
  expect(toast.error).not.toHaveBeenCalled()
  expect(state()).toMatchObject({ isSyncing: false, showSyncDialog: false })
})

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
    if (libraryActive) {
      await openLibrary()
      page.mockClear()
    }

    await database.delete('resumes', id)
    seed('local-new', { data: snapshot })

    await syncResumes([id])
    await client.fetchQuery(offlineOptionsQuery)

    expect(candidates()).toEqual(['local-new'])
    expect(page).toHaveBeenCalledTimes(libraryActive ? 1 : 0)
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

  expect(single.busy).toEqual([id])

  const batch = await state().deleteResumes(targets)

  expect(batch).toMatchObject({ busy: [id], removed: ['local-b'] })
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

test('上传已发出后切号，旧回执不清理原稿或结束新任务', async () => {
  const owner = 'v'
  const response = deferred<{ resume_id: string }>()

  upload.mockReturnValueOnce(response.promise)

  const pending = syncResumes([id])

  await vi.waitFor(() => expect(upload).toHaveBeenCalledOnce())

  const { resumeId, expectedOwner } = upload.mock.calls[0][3]

  expect(expectedOwner).toBe('u')

  login('v')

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
  expect(page).not.toHaveBeenCalled()

  next.reject(Error('回执丢失'))
  await newer
  expect(state().isSyncing).toBe(false)
  expect(toast.error).toHaveBeenCalledOnce()
})

test('读取异常不会被当成候选消失，无上传、无刷新且原稿保留', async () => {
  vi.spyOn(database, 'get').mockRejectedValueOnce(Error('读取异常'))

  await syncResumes([id])

  expect(candidates()).toEqual([id])
  expect(toast.error).toHaveBeenCalledExactlyOnceWith('1 份简历未能上传')
  expect(await local()).toBeDefined()
  expect(upload).not.toHaveBeenCalled()
  expect(page).not.toHaveBeenCalled()
})

test('上传已确认但另一窗口先删原稿时，仅提示核对，重读后显示云端及真实检查记录', async () => {
  await updatePreparation(id, 'u', (record) => ({
    ...record,
    sourceText: '原检查记录',
  }))

  await openLibrary()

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
  await client.fetchQuery(offlineOptionsQuery)
  expect(upload).toHaveBeenCalledOnce()
  expect(toast.success).not.toHaveBeenCalled()

  expect(toast.warning).toHaveBeenCalledExactlyOnceWith(
    '1 份已上传，请核对本地副本和检查记录后重试',
  )

  expect(await local()).toBeUndefined()
  expect(candidates()).toEqual([])
  expect(visibleRows()).toEqual(online)
  expect(counts()?.all).toBe(1)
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
  await openLibrary()
  await client.fetchQuery(offlineOptionsQuery)

  const visible = () => visibleRows().map((item) => item.resume_id)

  expect(visible()).toEqual(['local-b', id])

  page.mockRejectedValueOnce(Error('列表断开'))
  await syncResumes([id])
  expect(libraryState()?.error?.message).toBe('列表断开')
  expect(visible()).toEqual(['local-b'])
  expect(await local()).toBeUndefined()
  expect(toast.success).toHaveBeenCalledOnce()
  expect(toast.error).not.toHaveBeenCalled()
  expect(page).toHaveBeenCalledTimes(2)

  const target = upload.mock.calls[0][3].resumeId

  online = [
    {
      resume_id: target,
      created_at: '2026-05-01',
      updated_at: '2026-05-01',
      isOffline: false,
    },
  ]

  await state().invalidateLibrary()
  expect(libraryState()?.error).toBeNull()
  expect(visible()).toEqual([target, 'local-b'])
  expect(counts()?.all).toBe(2)
  expect(await database.count('resumes')).toBe(1)
  expect(upload).toHaveBeenCalledOnce()
  expect(page).toHaveBeenCalledTimes(3)
})

test('上传期间收到新增回声，分页只刷新一次，后续同版本更新去重', async () => {
  await openLibrary()

  const stop = subscribeToLibrary('u')
  const notify = subscribe.mock.calls[0][0]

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
  expect(page).toHaveBeenCalledTimes(2)
  expect(visibleRows()).toEqual(online)
  expect(counts()?.all).toBe(1)
  expect(await database.count('resumes')).toBe(0)
  expect(toast.success).toHaveBeenCalledOnce()

  for (const updated_at of ['2026-05-02T00:00:00Z', '2026-05-02 00:00:00+00']) {
    online = [{ ...online[0], updated_at }]
    notify({ eventType: 'UPDATE', new: online[0] })
  }

  await vi.waitFor(() => expect(libraryState()?.fetchStatus).toBe('idle'))
  expect(page).toHaveBeenCalledTimes(3)
  expect(upload).toHaveBeenCalledOnce()
  stop()
  await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce())
})

test.each([
  '@/modules/resume/adapters/migration',
  '@/modules/optimization/adapters/transfer-service',
])(
  '加载 %s 失败后保留选项，用户可重试，无提前读取、预留或上传',
  async (entry) => {
    vi.resetModules()
    vi.doMock('@/modules/resume/library/store', () => ({ default: store }))

    vi.doMock(entry, () => {
      throw Error('分包暂不可用')
    })

    const { syncResumes: coldSync } =
      await import('@/modules/resume/flows/offline-transfer/sync')

    try {
      const read = vi.spyOn(database, 'get')

      await coldSync([id])
      // 一项加载失败时，另一项并行导入可能还没结束。
      await vi.dynamicImportSettled()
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
      vi.doUnmock('@/modules/resume/library/store')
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

function duringUpload(action: () => unknown) {
  upload.mockImplementationOnce(async (_body, _info, _type, options) => {
    await action()

    return { resume_id: options.resumeId }
  })
}

test.each([null, 'u'])(
  '上传期间 %s 补充的检查记录同步到目标',
  async (owner) => {
    const record = (sourceText: string) =>
      updatePreparation(id, owner, (r) => ({ ...r, sourceText }))

    await record('同步前')
    duringUpload(() => record('后来补充'))
    await syncResumes([id])

    const target = upload.mock.calls[0][3].resumeId

    expect((await findPreparation(target, 'u'))?.sourceText).toBe('后来补充')
    expect(await local()).toBeUndefined()
  },
)

test('上传时改选另一份简历，不改变新的当前选择', async () => {
  current.getState().setCurrentResume(id, 'default')

  try {
    duringUpload(() => current.getState().setCurrentResume('other', 'default'))

    await syncResumes([id])
    expect(current.getState().resumeId).toBe('other')
    expect(await local()).toBeUndefined()
  } finally {
    current.getState().clearCurrentResume()
  }
})
