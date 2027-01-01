// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import Sync from '..'
import { deferred } from '../../../../../../tests/support/vitest/deferred'

const model = vi.hoisted(() => ({
  showSyncDialog: true,
  setShowSyncDialog: vi.fn(),
  offlineResumes: [] as object[],
  isSyncing: false,

  loadLibraryOfflineOptions: vi.fn(),
  syncResumes: vi.fn(),
}))

vi.mock('@/modules/resume/library/store', () => ({
  default: (select: (s: typeof model) => unknown) => select(model),
}))

vi.mock('@/modules/resume/adapters/indexeddb/summaries', () => ({
  getOfflineResumeSummaries: () => model.loadLibraryOfflineOptions(),
}))

vi.mock('../sync', () => ({ syncResumes: model.syncResumes }))

const local = {
  resume_id: 'local-1',
  display_name: '本地',
  description: '说明',
  created_at: '2026-12-01',
  type: 'default',
  isOffline: true,
}

const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  vi.resetAllMocks()
  client.clear()

  model.loadLibraryOfflineOptions.mockImplementation(
    async () => model.offlineResumes,
  )

  Object.assign(model, {
    showSyncDialog: true,
    isSyncing: false,
    offlineResumes: [
      local,
      { ...local, resume_id: 'local-2', display_name: '' },
    ],
  })
})

test('开窗读取候选，取消全选后只提交选中项，关闭重开恢复默认选择', async () => {
  const { rerender } = render(<Sync />)

  expect(model.loadLibraryOfflineOptions).toHaveBeenCalledOnce()

  expect(
    await screen.findByRole('checkbox', { name: '选择未命名简历' }),
  ).toBeChecked()

  fireEvent.click(screen.getByText(/全选/))
  expect(button('同步 0 个简历')).toBeDisabled()
  fireEvent.click(screen.getByText('本地'))
  fireEvent.click(button('同步 1 个简历'))
  expect(model.syncResumes).toHaveBeenCalledExactlyOnceWith(['local-1'])
  model.showSyncDialog = false
  rerender(<Sync />)
  model.showSyncDialog = true
  rerender(<Sync />)

  expect(
    await screen.findByRole('button', { name: '同步 2 个简历' }),
  ).toBeEnabled()
})

test('读取失败时可以重试，候选减少后不能提交已经消失的项', async () => {
  model.loadLibraryOfflineOptions.mockRejectedValueOnce(new Error('失败'))

  const { rerender } = render(<Sync />)

  fireEvent.click(await screen.findByRole('button', { name: '重试' }))
  expect(model.loadLibraryOfflineOptions).toHaveBeenCalledTimes(2)
  rerender(<Sync />)
  fireEvent.click(await screen.findByRole('checkbox', { name: '选择本地' }))
  client.setQueryData(['resume-library', 'offline'], [local])

  await waitFor(() =>
    expect(screen.getAllByRole('checkbox', { name: /^选择/ })).toHaveLength(1),
  )

  expect(button('同步 0 个简历')).toBeDisabled()
  client.setQueryData(['resume-library', 'offline'], [])
  await waitFor(() => expect(screen.getByText(/没有需要同步/)).toBeVisible())
})

test('两份同名稿按各自 ID 提交，上传中重开不能修改选项或再次提交', async () => {
  model.offlineResumes = [local, { ...local, resume_id: 'local-2' }]

  const { rerender } = render(<Sync />)
  const choices = await screen.findAllByRole('checkbox', { name: '选择本地' })

  fireEvent.click(choices[0])
  fireEvent.click(button('同步 1 个简历'))
  expect(model.syncResumes).toHaveBeenCalledExactlyOnceWith(['local-2'])
  model.isSyncing = true
  model.showSyncDialog = false
  rerender(<Sync />)
  model.showSyncDialog = true
  rerender(<Sync />)

  const busy = await screen.findByRole('button', { name: '同步中...' })

  expect(busy).toBeDisabled()

  for (const choice of screen.getAllByRole('checkbox'))
    expect(choice).toBeDisabled()
  fireEvent.click(busy)
  expect(model.syncResumes).toHaveBeenCalledOnce()
})

test.each(['默认全选', '手动全选'])(
  '%s 后更新候选，重试不会替用户同意新出现的同名稿',
  async (mode) => {
    const b = { ...local, resume_id: 'local-2' }

    model.offlineResumes = [local, b]
    render(<Sync />)

    await screen.findByRole('button', { name: '同步 2 个简历' })

    if (mode === '手动全选') {
      fireEvent.click(screen.getByText(/全选/))
      fireEvent.click(screen.getByText(/全选/))
    }

    fireEvent.click(button('同步 2 个简历'))

    const more = deferred<object[]>()

    model.loadLibraryOfflineOptions.mockReturnValueOnce(more.promise)

    const pending = client.invalidateQueries({
      queryKey: ['resume-library', 'offline'],
    })

    await waitFor(() => expect(button('同步 2 个简历')).toBeDisabled())
    more.resolve([{ ...local, resume_id: 'local-3' }, b])
    await pending
    await waitFor(() => expect(button('同步 1 个简历')).toBeEnabled())

    const choices = screen.getAllByRole('checkbox', { name: '选择本地' })

    expect(choices[0]).not.toBeChecked()
    expect(choices[1]).toBeChecked()
    fireEvent.click(button('同步 1 个简历'))

    expect(model.syncResumes.mock.calls).toEqual([
      [['local-1', 'local-2']],
      [['local-2']],
    ])

    fireEvent.click(choices[0])
    fireEvent.click(button('同步 2 个简历'))
    expect(model.syncResumes).toHaveBeenLastCalledWith(['local-3', 'local-2'])
  },
)

test('同名稿逐行显示本次提交结果，关闭后不沿用旧提示', async () => {
  model.offlineResumes = [local, { ...local, resume_id: 'local-2' }]

  model.syncResumes.mockResolvedValueOnce(
    new Map([
      ['local-2', '上传结果待核实，请重试同步'],
      ['local-1', '本地与云端内容不同，请核对两份简历'],
    ]),
  )

  const { rerender } = render(<Sync />)

  fireEvent.click(await screen.findByRole('button', { name: '同步 2 个简历' }))

  const entries = screen.getAllByRole('checkbox', { name: '选择本地' })

  expect(await screen.findByText(/内容不同/)).toBeVisible()
  expect(entries[0]).toHaveAccessibleDescription(/内容不同/)
  expect(entries[1]).toHaveAccessibleDescription(/结果待核实/)

  model.showSyncDialog = false
  rerender(<Sync />)
  model.showSyncDialog = true
  rerender(<Sync />)

  expect(
    await screen.findByRole('button', { name: '同步 2 个简历' }),
  ).toBeEnabled()

  expect(screen.queryByText(/内容不同|结果待核实/)).not.toBeInTheDocument()
})

test('关闭退出中重开，前一批迟到的行提示不能覆盖本次选择', async () => {
  const prior = deferred<Map<string, string>>()

  model.syncResumes.mockReturnValueOnce(prior.promise)

  const { rerender } = render(<Sync />)

  fireEvent.click(await screen.findByRole('button', { name: '同步 2 个简历' }))
  model.showSyncDialog = false
  rerender(<Sync />)
  model.showSyncDialog = true
  rerender(<Sync />)

  await act(async () => {
    prior.resolve(new Map([['local-1', '上次上传结果待核实']]))
    await prior.promise
  })

  expect(screen.queryByText(/上次上传/)).not.toBeInTheDocument()
})
