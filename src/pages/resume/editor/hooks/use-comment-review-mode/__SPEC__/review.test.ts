import { deferred } from '../../../../../../../tests/support/vitest/deferred'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { resumeChanges } from '@/modules/resume/application/changes'
import { notifyWorkingDocumentPersisted } from '@/modules/resume/application/working-document-sync'
// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import { CommentError } from '@/modules/review/contracts/errors'
import { assertWorkingDocumentCommentsReady } from '@/modules/review/flows/sync/subscriptions'
import { useCommentReviewMode } from '../review-mode'
import { useWorkingDocumentCommentSync } from '../document-sync'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  prepare: vi.fn(),
  refreshThreads: vi.fn(),
  client: {
    getAccessContext: vi.fn(),
    getAuthenticatedUserId: vi.fn(),
    syncWorkingDocument: vi.fn(),
    bootstrapScope: vi.fn(),
  },
  state: {
    scope: { id: 'scope', documentHash: 'old', documentRevision: 1 },
    lastEventSeq: 7,
    replaceScope: vi.fn(),
    applyDocumentSync: vi.fn(),
    setContentNotice: vi.fn(),
  },
}))

vi.mock('@/modules/identity/store', () => ({
  default: (select: (s: unknown) => unknown) =>
    select({ currentUser: { id: 'owner' } }),
}))

vi.mock('@/modules/resume/adapters/history/queries/versions', () => ({
  listResumeVersions: api.list,
}))

vi.mock('@/modules/template/application/resume-history', () => ({
  getResumeHistoryVersionSnapshot: api.get,
}))

vi.mock('@/modules/review/domain/anchors/document.ts', () => ({
  buildCommentAnchorDocument: () => ({
    document: { nodes: [{ nodeKey: 'projects' }, { nodeKey: 'work' }] },
    documentHash: 'new',
  }),
}))

vi.mock('../prepare-write', () => ({
  usePrepareWorkingCommentWrite: () => api.prepare,
}))

vi.mock('@/modules/review/flows/threads/context', () => ({
  useResumeCommentStore: () => api.state.scope.id,
  useResumeCommentContext: () => ({
    client: api.client,
    refreshThreads: api.refreshThreads,
    store: { getState: () => api.state },
  }),
}))

const options = { resumeId: 'r', enabled: true, workingLabel: '正在编辑' }
const snapshot = {} as PersistedResumeSnapshot

const synced = {
  versionId: 1,
  documentRevision: 2,
  documentHash: 'new',
  changes: [],
}

const { client, state } = api

beforeEach(() => {
  workspaceQueryClient.clear()
  vi.resetAllMocks()
  api.state.lastEventSeq = 7
  api.refreshThreads.mockResolvedValue(undefined)
  api.prepare.mockResolvedValue(undefined)
  api.client.getAuthenticatedUserId.mockReturnValue('owner')

  api.list.mockResolvedValue([
    { id: 1, status: 'active' },
    {
      id: 2,
      status: 'frozen',
      version_no: 2,
      version_name: ' 历史版 ',
      projection_reference_date: '2026-11-01',
    },
  ])

  api.get.mockResolvedValue({ name: '存档' })
  client.getAccessContext.mockReturnValue({ kind: 'owner', resumeId: 'r' })

  client.syncWorkingDocument.mockResolvedValue({ data: synced, eventSeq: 8 })

  client.bootstrapScope.mockResolvedValue({
    data: {
      scope: { documentHash: 'other', documentRevision: 4 },
      threads: [],
    },
    eventSeq: 7,
  })
})

test('快速保存后刷新本人的工作稿评论，首次进入和审阅历史时不重复请求', () => {
  const { rerender, unmount } = renderHook(
    (working: boolean) => useWorkingDocumentCommentSync('r', working),
    { initialProps: true },
  )

  resumeChanges.publish('other', 'version')
  resumeChanges.publish('owner', 'renamed')
  expect(api.refreshThreads).not.toHaveBeenCalled()
  resumeChanges.publish('owner', 'version')
  expect(api.refreshThreads).toHaveBeenCalledOnce()
  rerender(false)
  resumeChanges.publish('owner', 'version')
  expect(api.refreshThreads).toHaveBeenCalledOnce()
  unmount()
})

test('切换历史版使用当时快照，删除正在看的版本自动退回当前正文', async () => {
  const { result, rerender } = renderHook(
    (enabled: boolean) => useCommentReviewMode({ ...options, enabled }),
    { initialProps: true },
  )

  await waitFor(() => expect(result.current.sources).toHaveLength(2))

  act(() => result.current.selectSource('history:2'))
  await waitFor(() => expect(result.current.selectedKey).toBe('history:2'))
  expect(api.get).toHaveBeenCalledWith(2, 'r')

  expect(result.current).toMatchObject({
    isWorking: false,
    access: { kind: 'owner', versionId: 2 },
    sourceLabel: 'V2 · 历史版',
    snapshotOverride: { name: '存档' },
  })

  // 正常审阅历史版本时收起再打开评论面板，保持当前历史审阅。
  rerender(false)
  rerender(true)
  expect(result.current.selectedKey).toBe('history:2')

  api.list.mockResolvedValueOnce([{ id: 1, status: 'active' }])
  act(() => resumeChanges.publish('owner', 'version'))
  await waitFor(() => expect(result.current.error).toContain('已删除'))

  expect(result.current).toMatchObject({
    isWorking: true,
    snapshotOverride: null,
    access: { kind: 'owner', resumeId: 'r' },
  })

  expect(result.current.error).toContain('已删除')
  expect(result.current.sources).toHaveLength(1)

  // 收起再打开评论面板后不再残留已删除提示。
  rerender(false)
  rerender(true)
  expect(result.current.error).toBeNull()
})

test('失败保留工作版，重试后可以手动切回，协作者不请求所有者历史', async () => {
  const { result, rerender } = renderHook(
    (collaboratorMode: boolean) =>
      useCommentReviewMode({ ...options, collaboratorMode }),
    { initialProps: false },
  )

  await waitFor(() => expect(result.current.sources).toHaveLength(2))
  api.get.mockRejectedValueOnce(Error('读取失败'))

  act(() => result.current.selectSource('history:2'))
  await waitFor(() => expect(result.current.error).toBe('读取失败'))
  expect(result.current.isWorking).toBe(true)
  expect(result.current.switching).toBe(false)

  const retry = deferred<unknown>()

  api.get.mockReturnValueOnce(retry.promise)
  act(() => result.current.selectSource('history:2'))
  await waitFor(() => expect(result.current.switching).toBe(true))
  expect(result.current.error).toBeNull()

  await act(async () => {
    retry.resolve({ name: '存档' })
    await retry.promise
  })

  await waitFor(() => expect(result.current.isWorking).toBe(false))
  expect(result.current.switching).toBe(false)
  act(() => result.current.selectSource('working'))
  expect(result.current.snapshotOverride).toBeNull()
  act(() => result.current.selectSource('history:2'))
  expect(result.current.isWorking).toBe(false)
  rerender(true)
  expect(result.current.sources).toHaveLength(1)
  expect(result.current.isWorking).toBe(true)
  expect(api.get).toHaveBeenCalledTimes(2)
  expect(api.list).toHaveBeenCalledOnce()
})

test('读取历史期间切换简历，旧版本返回后正文与评论仍指向新稿', async () => {
  const { result, rerender } = renderHook(
    (resumeId: string) => useCommentReviewMode({ ...options, resumeId }),
    { initialProps: 'first' },
  )

  await waitFor(() => expect(result.current.sources).toHaveLength(2))

  const read = deferred<unknown>()

  api.get.mockReturnValueOnce(read.promise)
  act(() => result.current.selectSource('history:2'))
  expect(result.current.switching).toBe(true)
  api.list.mockResolvedValueOnce([{ id: 3, status: 'active' }])
  rerender('second')

  await act(async () => {
    read.resolve({ name: '旧稿' })
    await read.promise
  })

  await waitFor(() => expect(result.current.sourcesLoading).toBe(false))

  expect(result.current).toMatchObject({
    access: { kind: 'owner', resumeId: 'second' },
    snapshotOverride: null,
    selectedKey: 'working',
    switching: false,
    error: null,
  })
})

test('冲突后重读到不同投影时停止，不能借用较新修订提交旧正文', async () => {
  client.syncWorkingDocument.mockRejectedValueOnce(
    new CommentError('stale_document', '修订冲突'),
  )

  const { unmount } = renderHook(() => useWorkingDocumentCommentSync('r'))

  await notifyWorkingDocumentPersisted('r', snapshot)

  await expect(assertWorkingDocumentCommentsReady('r')).rejects.toMatchObject({
    code: 'stale_document',
  })

  expect(client.syncWorkingDocument).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ expectedDocumentRevision: 1 }),
  )

  expect(state.replaceScope).toHaveBeenCalledWith(
    expect.objectContaining({
      eventSeq: 7,
      scope: expect.objectContaining({ documentHash: 'other' }),
    }),
  )

  expect(state.applyDocumentSync).not.toHaveBeenCalled()

  unmount()

  await expect(assertWorkingDocumentCommentsReady('r')).rejects.toThrow(
    /初始化/,
  )
})

test('冲突后已是目标投影时使用最新事件，不再重复提交', async () => {
  client.syncWorkingDocument.mockRejectedValueOnce(
    new CommentError('stale_document', '修订冲突'),
  )

  client.bootstrapScope.mockResolvedValueOnce({
    data: { scope: { documentHash: 'new', documentRevision: 4 }, threads: [] },
    eventSeq: 9,
  })

  renderHook(() => useWorkingDocumentCommentSync('r'))
  await notifyWorkingDocumentPersisted('r', snapshot)
  await assertWorkingDocumentCommentsReady('r')

  expect(client.syncWorkingDocument).toHaveBeenCalledOnce()

  expect(state.replaceScope).toHaveBeenCalledWith(
    expect.objectContaining({ eventSeq: 9 }),
  )

  expect(state.applyDocumentSync).not.toHaveBeenCalled()
})

test('评论同步失败独立记录，不反向标记简历保存失败，恢复后不重复报错', async () => {
  client.syncWorkingDocument.mockRejectedValueOnce(Error('网络中断'))
  renderHook(() => useWorkingDocumentCommentSync('r'))
  await notifyWorkingDocumentPersisted('r', snapshot)

  await expect(assertWorkingDocumentCommentsReady('r')).rejects.toThrow(
    '网络中断',
  )

  await notifyWorkingDocumentPersisted('r', snapshot)
  await expect(assertWorkingDocumentCommentsReady('r')).resolves.toBeUndefined()

  expect(state.applyDocumentSync).toHaveBeenCalledWith({
    ...synced,
    eventSeq: 8,
    nodeOrder: ['projects', 'work'],
  })

  expect(api.refreshThreads).not.toHaveBeenCalled()
})

test.each([
  [0, 0],
  [1, 1],
  [2, 1],
])(
  '工作稿事件断档时仅对当前或更新的修订刷新评论，收到修订 %i',
  async (documentRevision, refreshes) => {
    client.syncWorkingDocument.mockResolvedValueOnce({
      data: { ...synced, documentRevision },
      eventSeq: 10,
    })

    renderHook(() => useWorkingDocumentCommentSync('r'))
    await notifyWorkingDocumentPersisted('r', snapshot)
    expect(state.applyDocumentSync).toHaveBeenCalledOnce()
    expect(api.refreshThreads).toHaveBeenCalledTimes(refreshes)
  },
)

test('切换到其他文档后丢弃迟到结果，准备失败单独提示', async () => {
  api.prepare.mockRejectedValue(Error('无法准备'))

  client.syncWorkingDocument.mockImplementationOnce(async () => {
    client.getAccessContext.mockReturnValue({
      kind: 'owner',
      resumeId: 'other',
    })

    return { data: synced, eventSeq: 9 }
  })

  renderHook(() => useWorkingDocumentCommentSync('r'))
  await notifyWorkingDocumentPersisted('r', snapshot)
  expect(state.applyDocumentSync).not.toHaveBeenCalled()
  expect(state.setContentNotice).toHaveBeenCalledWith('无法准备')
})
