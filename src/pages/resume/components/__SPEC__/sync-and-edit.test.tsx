// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import Sync from '../sync-resumes-dialog'
import Edit from '../edit-resume-dialog'

const model = vi.hoisted(() => ({
  showSyncDialog: true,
  setShowSyncDialog: vi.fn(),
  offlineResumes: [] as object[],
  libraryGeneration: 0,
  isSyncing: false,
  libraryActive: true,
  libraryOfflineLoading: false,
  libraryOfflineError: null as null | string,
  loadLibraryOfflineOptions: vi.fn(),
  syncResumes: vi.fn(),
}))

const actions = vi.hoisted(() => ({
  local: vi.fn(),
  cloud: vi.fn(),
  success: vi.fn(),
  close: vi.fn(),
}))

vi.mock('@/store/resume-library', () => ({
  default: Object.assign(
    (select: (s: typeof model) => unknown) => select(model),
    { getState: () => model },
  ),
}))

vi.mock('@/modules/resume/adapters/indexeddb/mutations', () => ({
  updateOfflineResumeMeta: actions.local,
}))

vi.mock('@/modules/resume/adapters/supabase/config', () => ({
  updateResumeLibraryMeta: actions.cloud,
}))

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const local = {
  resume_id: 'local-1',
  display_name: '本地',
  description: '说明',
  created_at: '2026-12-01',
  type: 'default',
  isOffline: true,
}

const props = {
  onOpenChange: actions.close,
  onSuccess: actions.success,
  open: true,
}

const button = (name: string) => screen.getByRole('button', { name })

const edit = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } })

beforeEach(() => {
  vi.resetAllMocks()

  Object.assign(model, {
    showSyncDialog: true,
    libraryGeneration: 0,
    libraryOfflineLoading: false,
    libraryOfflineError: null,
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
  model.libraryOfflineError = '失败'

  const { rerender } = render(<Sync />)

  fireEvent.click(await screen.findByRole('button', { name: '重试' }))
  expect(model.loadLibraryOfflineOptions).toHaveBeenLastCalledWith(true)
  model.libraryOfflineError = null
  rerender(<Sync />)
  fireEvent.click(await screen.findByRole('checkbox', { name: '选择本地' }))
  model.offlineResumes = [local]
  rerender(<Sync />)
  expect(button('同步 0 个简历')).toBeDisabled()
  model.offlineResumes = []
  rerender(<Sync />)
  await waitFor(() => expect(screen.getByText(/没有需要同步/)).toBeVisible())
})

test('本地修改截去多余空格，空名称使用默认值', async () => {
  actions.local.mockResolvedValueOnce({
    display_name: '未命名简历',
    description: '项目经历',
    updated_at: 'r2',
  })

  render(<Edit {...props} resume={local} />)
  edit(await screen.findByPlaceholderText('例如：前端开发简历'), '   ')
  edit(screen.getByPlaceholderText('例如：前端岗位投递'), '  项目经历  ')
  fireEvent.click(button('保存'))

  await waitFor(() =>
    expect(actions.success).toHaveBeenCalledWith({
      display_name: '未命名简历',
      description: '项目经历',
      updated_at: 'r2',
    }),
  )

  expect(actions.local).toHaveBeenCalledWith(
    'local-1',
    {
      display_name: '未命名简历',
      description: '项目经历',
    },
    local,
  )

  expect(actions.cloud).not.toHaveBeenCalled()
  expect(actions.close).toHaveBeenCalledWith(false)
})

test('云端重试保留输入，成功按服务端的时间和实际值通知列表', async () => {
  actions.cloud.mockRejectedValueOnce(Error('离线')).mockResolvedValueOnce({
    display_name: '回执',
    description: null,
    updated_at: 'v2',
  })

  render(
    <Edit {...props} resume={{ ...local, resume_id: 'r', isOffline: false }} />,
  )

  const field = await screen.findByPlaceholderText('例如：前端开发简历')

  edit(field, '  名称  ')
  fireEvent.click(button('保存'))

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('离线')),
  )

  expect(actions.close).not.toHaveBeenCalled()
  expect(field).toHaveValue('  名称  ')
  fireEvent.click(button('保存'))

  await waitFor(() =>
    expect(actions.success).toHaveBeenCalledWith({
      display_name: '回执',
      description: '',
      updated_at: 'v2',
    }),
  )
})

test('提交中切换账号不刷新新账号列表', async () => {
  actions.local.mockImplementation(async () => {
    model.libraryGeneration++
  })

  render(<Edit {...props} resume={local} />)
  fireEvent.click(await screen.findByRole('button', { name: '保存' }))
  await waitFor(() => expect(actions.local).toHaveBeenCalledOnce())
  expect(actions.success).not.toHaveBeenCalled()
  expect(actions.close).not.toHaveBeenCalled()
})
