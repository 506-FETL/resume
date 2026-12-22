import { notifyWorkingDocumentPersisted } from '@/modules/resume/application/working-document-sync'
// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/snapshot'
import { assertWorkingDocumentCommentsReady } from '@/flows/review/sync/subscriptions'
import { useCommentReviewMode } from '../review-mode'
import { useWorkingDocumentCommentSync } from '../document-sync'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  prepare: vi.fn(),
  client: {
    getAccessContext: vi.fn(),
    syncWorkingDocument: vi.fn(),
    bootstrapScope: vi.fn(),
  },
  state: {
    scope: { id: 'scope', documentHash: 'old', documentRevision: 1 },
    replaceScope: vi.fn(),
    applyDocumentSync: vi.fn(),
    setContentNotice: vi.fn(),
  },
}))

vi.mock('@/modules/resume/adapters/history/queries', () => ({
  listResumeVersions: api.list,
  getResumeVersionForShare: api.get,
}))

vi.mock('@/modules/resume/domain/snapshot', () => ({
  mapSourceToPersistedSnapshot: (s: unknown) => s,
}))

vi.mock('@/modules/review/adapters/api/client.ts', () => ({
  isResumeCommentClientError: (e: { code?: string }) => !!e.code,
}))

vi.mock('@/modules/review/domain/anchors/document.ts', () => ({
  buildCommentAnchorDocument: () => ({
    document: { body: '新内容' },
    documentHash: 'new',
  }),
}))

vi.mock('../prepare-write', () => ({
  usePrepareWorkingCommentWrite: () => api.prepare,
}))

vi.mock('@/flows/review/threads/context', () => ({
  useResumeCommentStore: () => api.state.scope.id,
  useResumeCommentContext: () => ({
    client: api.client,
    store: { getState: () => api.state },
  }),
}))

const options = { resumeId: 'r', enabled: true, workingLabel: '正在编辑' }
const snapshot = {} as PersistedResumeSnapshot
const { client, state } = api

beforeEach(() => {
  vi.resetAllMocks()
  api.prepare.mockResolvedValue(undefined)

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

  api.get.mockResolvedValue({ snapshot: { name: '存档' } })
  client.getAccessContext.mockReturnValue({ kind: 'owner', resumeId: 'r' })

  client.syncWorkingDocument.mockResolvedValue({
    data: { updated: true },
    eventSeq: 8,
  })

  client.bootstrapScope.mockResolvedValue({
    data: {
      scope: { documentHash: 'other', documentRevision: 4 },
      threads: [],
    },
    eventSeq: 7,
  })
})

test('切换历史版使用当时快照，删除正在看的版本自动退回当前正文', async () => {
  const { result } = renderHook(() => useCommentReviewMode(options))

  await waitFor(() => expect(result.current.sources).toHaveLength(2))

  await act(async () => {
    expect(await result.current.selectSource('history:2')).toBe(true)
  })

  expect(result.current).toMatchObject({
    isWorking: false,
    access: { kind: 'owner', versionId: 2 },
    sourceLabel: 'V2 · 历史版',
    snapshotOverride: { name: '存档' },
  })

  act(() => {
    window.dispatchEvent(
      new CustomEvent('resume-history-version-deleted', {
        detail: { historyVersionId: 2 },
      }),
    )
  })

  expect(result.current).toMatchObject({
    isWorking: true,
    snapshotOverride: null,
    access: { kind: 'owner', resumeId: 'r' },
  })

  expect(result.current.error).toContain('已删除')
  expect(result.current.sources).toHaveLength(1)
})

test('失败保留工作版，重试后可以手动切回，协作者不请求所有者历史', async () => {
  const { result, rerender } = renderHook(
    (collaboratorMode: boolean) =>
      useCommentReviewMode({ ...options, collaboratorMode }),
    { initialProps: false },
  )

  await waitFor(() => expect(result.current.sources).toHaveLength(2))
  api.get.mockRejectedValueOnce(Error('读取失败'))

  await act(async () => {
    expect(await result.current.selectSource('history:2')).toBe(false)
  })

  expect(result.current).toMatchObject({
    isWorking: true,
    error: '读取失败',
    switching: false,
  })

  await act(async () => {
    await result.current.selectSource('history:2')
  })

  await act(async () => {
    await result.current.selectSource('working')
  })

  expect(result.current.snapshotOverride).toBeNull()
  rerender(true)
  expect(await result.current.selectSource('history:2')).toBe(false)
  expect(api.list).toHaveBeenCalledOnce()
})

test('正文版本冲突只重试一次，使用最新版本号并按返回事件序号更新评论', async () => {
  client.syncWorkingDocument.mockRejectedValueOnce({ code: 'stale_document' })

  const { unmount } = renderHook(() => useWorkingDocumentCommentSync('r'))

  await notifyWorkingDocumentPersisted('r', snapshot)
  await assertWorkingDocumentCommentsReady('r')

  expect(
    client.syncWorkingDocument.mock.calls.map(
      ([item]) => item.expectedDocumentRevision,
    ),
  ).toEqual([1, 4])

  expect(state.replaceScope).toHaveBeenCalledWith(
    expect.objectContaining({ eventSeq: 7 }),
  )

  expect(state.applyDocumentSync).toHaveBeenCalledWith({
    updated: true,
    eventSeq: 8,
  })

  unmount()

  await expect(assertWorkingDocumentCommentsReady('r')).rejects.toThrow(
    /初始化/,
  )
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
})

test('切换到其他文档后丢弃迟到结果，准备失败单独提示', async () => {
  api.prepare.mockRejectedValue(Error('无法准备'))

  client.syncWorkingDocument.mockImplementationOnce(async () => {
    client.getAccessContext.mockReturnValue({
      kind: 'owner',
      resumeId: 'other',
    })

    return { data: { updated: true }, eventSeq: 9 }
  })

  renderHook(() => useWorkingDocumentCommentSync('r'))
  await notifyWorkingDocumentPersisted('r', snapshot)
  expect(state.applyDocumentSync).not.toHaveBeenCalled()
  expect(state.setContentNotice).toHaveBeenCalledWith('无法准备')
})
