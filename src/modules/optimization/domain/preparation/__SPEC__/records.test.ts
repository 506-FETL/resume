// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { onlineManager } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  useDerivedMetadata,
  usePreparationRecord,
} from '@/modules/optimization/flows/preparation/hooks'
import { sectionFields } from '@/modules/optimization/adapters/evidence-service'
import {
  findPreparation,
  loadPreparation,
  updatePreparation,
} from '../../../adapters/preparation/storage'

const io = vi.hoisted(() => ({
  open: vi.fn(),
  transaction: () => ({
    store: { get: vi.fn(), put: vi.fn() },
    done: Promise.resolve(),
  }),
  get: vi.fn(),
  delete: vi.fn(),
  derived: vi.fn(),
  user: { currentUser: { id: 'owner' }, authStatus: 'ready' },
}))

vi.mock('idb', () => ({ openDB: io.open }))

vi.mock('@/modules/resume/flows/access', () => ({
  getAccessibleResumeDerivedMetadata: io.derived,
}))

vi.mock('@/modules/identity/store', () => ({
  default: (selector: (value: typeof io.user) => unknown) => selector(io.user),
}))

beforeEach(() => {
  vi.clearAllMocks()
  io.get.mockReset()
  io.open.mockResolvedValue(io)
  io.user.currentUser.id = 'owner'
  io.user.authStatus = 'ready'
})

afterEach(() => {
  cleanup()
  onlineManager.setOnline(true)
})

it('离线简历断网仍从 IndexedDB 读取来源和派生记录', async () => {
  onlineManager.setOnline(false)

  const record = { evidence: [{ id: 'local' }], resolutions: {} }

  io.get.mockResolvedValueOnce(record)
  io.derived.mockResolvedValueOnce({ keywords: ['本地'] })

  const { result } = renderHook(() => ({
    record: usePreparationRecord('local-1'),
    derived: useDerivedMetadata('local-1', true),
  }))

  await waitFor(() => expect(result.current.record.record).toEqual(record))
  expect(result.current.derived.metadata).toEqual({ keywords: ['本地'] })
})

it('打开数据库失败后重试，访客只能查询本地简历记录', async () => {
  vi.resetModules()

  const storage = await import('../../../adapters/preparation/storage')

  io.open.mockRejectedValueOnce(new Error('暂时不可用'))

  await expect(storage.findPreparation('local-1', null)).rejects.toThrow(
    '暂时不可用',
  )

  expect(await storage.findPreparation('local-1', null)).toBeNull()
  expect(io.get).toHaveBeenCalledWith('records', 'guest:local-1')
  await expect(loadPreparation('cloud', null)).rejects.toThrow('请登录')
  io.get.mockResolvedValueOnce({ evidence: [], resolutions: {} })

  expect(await findPreparation('cloud', 'owner')).toEqual({
    evidence: [],
    resolutions: {},
  })

  expect(io.get).toHaveBeenLastCalledWith('records', 'account:owner:cloud')
})

it('身份未确认前暂停读取，首次失败可重试，后台刷新失败保留原记录', async () => {
  io.user.authStatus = 'unknown'

  const { result, rerender } = renderHook(() => usePreparationRecord('resume'))

  expect(io.get).not.toHaveBeenCalled()
  io.get.mockRejectedValueOnce(new Error('首次失败'))
  io.user.authStatus = 'ready'
  rerender()
  await waitFor(() => expect(result.current.error).toBe('首次失败'))

  const record = { evidence: [{ id: 'field' }], resolutions: {} }

  io.get.mockResolvedValueOnce(record)
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.record).toEqual(record))
  io.get.mockRejectedValueOnce('断开')

  await act(async () => {
    await updatePreparation('other', 'owner', (record) => record)
  })

  expect(io.get).toHaveBeenCalledTimes(2)
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.error).toBe('读取检查记录失败'))
  expect(result.current.record).toEqual(record)
  expect(result.current.loading).toBe(false)
})

it('账号切换后迟到的派生元数据不能覆盖新账号，失败允许重试', async () => {
  let resolve!: (record: unknown) => void

  io.derived
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done
      }),
    )
    .mockRejectedValueOnce(new Error('无权限'))

  const { result, rerender } = renderHook(() =>
    useDerivedMetadata('resume', true),
  )

  io.user.currentUser.id = 'next'
  rerender()
  await waitFor(() => expect(result.current.error).toBe('无权限'))

  await act(async () => {
    resolve({ keywords: ['旧账号'] })
  })

  expect(result.current.metadata).toBeNull()
  io.derived.mockResolvedValueOnce({ keywords: ['开发'] })
  act(() => result.current.retry())

  await waitFor(() =>
    expect(result.current.metadata?.keywords).toEqual(['开发']),
  )

  expect(result.current.error).toBeNull()
})

it('隐藏经历的核实记录只有显式请求时返回，按稳定条目标识定位', () => {
  const items = [{ hidden: true, entryId: 'stable', workInfo: '开发' }]

  expect(sectionFields(items, '/items')).toEqual([])

  expect(sectionFields(items, '/items', true)).toEqual([
    { path: '/items/@stable/workInfo', text: '开发' },
  ])
})
