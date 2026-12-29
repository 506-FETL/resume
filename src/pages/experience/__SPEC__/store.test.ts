import { afterEach, expect, test, vi } from 'vitest'
import { useExperiencePageStore as page } from '../store'
import { deferred } from '../../../../tests/support/vitest/deferred'

const remove = vi.hoisted(() => vi.fn())
const success = vi.hoisted(() => vi.fn())

vi.mock('sonner', () => ({ toast: { success } }))

vi.mock('@/modules/experience/flows/sources', async () => {
  const { createStore } = await import('zustand/vanilla')

  return {
    useExperienceSourcesStore: createStore(() => ({ generation: 1, remove })),
  }
})

import { useExperienceSourcesStore as sources } from '@/modules/experience/flows/sources'

const read = page.getState
const a = { id: 'a', updatedAt: '2026-12-20T00:00:00Z', name: '笔记' }
const b = { id: 'b', updatedAt: '2026-12-21T00:00:00Z', name: '报告' }
const c = { id: 'c', updatedAt: '2026-12-22T00:00:00Z', name: '作品' }
const uploaded = { sourceId: 'd', versionId: 'new', name: '附件' }

afterEach(() => {
  page.setState(page.getInitialState(), true)
  vi.resetAllMocks()
})

test('跨页选择对同一资料去重，取消当前页保留其他页，筛选清空选中项', () => {
  read().setSelectionMode(true)
  read().toggleSource(a)
  read().togglePage([a, b])
  read().togglePage([c])
  expect(read().selectedSources).toEqual([a, b, c])
  read().togglePage([a, b])
  expect(read().selectedSources).toEqual([c])
  read().setOffset(10)
  read().setFilter('files')
  expect(read()).toMatchObject({ offset: 0, selectedSources: [] })
  read().toggleSource(a)
  read().toggleSource(a)
  expect(read().selectedSources).toEqual([])
})

test('删除成功项立即移出选择，失败项可单独重试，等待期间不重复发出请求', async () => {
  const slow = deferred<void>()

  remove
    .mockReturnValueOnce(slow.promise)
    .mockRejectedValueOnce(new Error('稍后重试'))

  read().setSelectionMode(true)
  read().togglePage([a, b])
  read().requestDelete([a, b])

  const deleting = read().deleteSources()

  read().setDeleteOpen(false)
  read().requestDelete([c])
  await read().deleteSources()
  expect(read().deleteOpen).toBe(true)
  expect(remove).toHaveBeenCalledTimes(2)
  slow.resolve()
  await deleting

  expect(read()).toMatchObject({
    deleting: false,
    deleteTargets: [b],
    selectedSources: [b],
    deleteProgress: { completed: 2, total: 2 },
  })

  expect(read().deleteError).toContain('已删除 1 份资料')
  expect(success).not.toHaveBeenCalled()
  await read().deleteSources()

  expect(remove).toHaveBeenLastCalledWith(
    'b',
    b.updatedAt,
    expect.any(AbortSignal),
  )

  expect(read()).toMatchObject({
    selectionMode: false,
    selectedSources: [],
    deleteOpen: false,
    deleteError: null,
  })

  expect(success).toHaveBeenCalledOnce()
})

test('切换账号取消删除队列，迟到的失败不带回原账户选择', async () => {
  const pending = deferred<void>()

  remove.mockReturnValue(pending.promise)
  read().requestDelete([a, b, c])

  const operation = read().deleteSources()

  expect(remove).toHaveBeenCalledTimes(2)
  sources.setState({ generation: sources.getState().generation + 1 })
  expect(remove.mock.calls[0][2].aborted).toBe(true)
  pending.reject(new Error('旧账号'))
  await operation
  expect(remove).toHaveBeenCalledTimes(2)

  expect(read()).toMatchObject({
    deleting: false,
    deleteTargets: [],
    deleteOpen: false,
    deleteError: null,
  })
})

test('上传后默认选择最后一份，期间浏览过其他资料则保持用户选择', () => {
  read().setQuery('文章')
  read().setFilter('paste')
  read().setOffset(20)
  read().openUpload('files')
  read().finishUpload([{ ...uploaded, sourceId: 'old' }, uploaded])

  expect(read()).toMatchObject({
    sourceId: 'd',
    versionId: 'new',
    filter: 'all',
    query: '',
    offset: 0,
  })

  read().openUpload('paste')
  read().select('a', 'manual', 'block')
  read().finishUpload([uploaded])
  read().closeDetail()
  read().finishUpload([uploaded])

  expect(read()).toMatchObject({
    sourceId: 'a',
    versionId: 'manual',
    blockId: 'block',
    detailOpen: false,
  })
})
