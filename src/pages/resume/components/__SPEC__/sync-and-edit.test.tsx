// @vitest-environment jsdom
import { deferred } from '../../../../../tests/support/vitest/deferred'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import Edit from '../edit-resume-dialog'

const model = vi.hoisted(() => ({
  invalidateLibrary: vi.fn(),
}))

const actions = vi.hoisted(() => ({
  local: vi.fn(),
  cloud: vi.fn(),
  close: vi.fn(),
}))

vi.mock('@/modules/resume/library/store', () => ({
  default: Object.assign(
    (select: (s: typeof model) => unknown) => select(model),
    { getState: () => model },
  ),
}))

vi.mock('@/modules/resume/adapters/indexeddb/mutations', () => ({
  updateOfflineResumeMeta: actions.local,
}))

vi.mock('@/modules/resume/adapters/supabase/library-events', () => ({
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
  open: true,
}

const button = (name: string) => screen.getByRole('button', { name })

const edit = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } })

beforeEach(() => {
  vi.resetAllMocks()
})

test('本地修改截去多余空格，空名称使用默认值', async () => {
  actions.local.mockResolvedValueOnce({
    display_name: '未命名简历',
    description: '项目经历',
    updated_at: 'r2',
  })

  render(<Edit {...props} resume={local} />)
  edit(await screen.findByRole('textbox', { name: '简历名称' }), '   ')
  edit(screen.getByRole('textbox', { name: '简历描述' }), '  项目经历  ')
  fireEvent.click(button('保存'))

  await waitFor(() => expect(model.invalidateLibrary).toHaveBeenCalledOnce())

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

  const field = await screen.findByRole('textbox', { name: '简历名称' })

  edit(field, '  名称  ')
  fireEvent.click(button('保存'))

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('离线')),
  )

  expect(actions.close).not.toHaveBeenCalled()
  expect(field).toHaveValue('  名称  ')
  fireEvent.click(button('保存'))

  await waitFor(() => expect(model.invalidateLibrary).toHaveBeenCalledOnce())
})

test('保存期间锁定本次提交的名称和描述，失败后保留输入并恢复编辑', async () => {
  const pending = deferred<never>()

  actions.local.mockReturnValueOnce(pending.promise)
  render(<Edit {...props} resume={local} />)

  const name = screen.getByRole('textbox', { name: /简历名称/ })
  const description = screen.getByRole('textbox', { name: /简历描述/ })

  edit(name, '本次标题')
  edit(description, '本次说明')
  fireEvent.click(button('保存'))
  await waitFor(() => expect(actions.local).toHaveBeenCalledOnce())

  expect(name).toHaveAttribute('readonly')
  expect(description).toHaveAttribute('readonly')
  fireEvent.keyDown(name, { key: 'Escape' })
  expect(button('取消')).toBeDisabled()
  expect(actions.close).not.toHaveBeenCalled()

  await act(async () => pending.reject(Error('保存失败')))

  expect(name).not.toHaveAttribute('readonly')
  expect(description).not.toHaveAttribute('readonly')
  expect(name).toHaveValue('本次标题')
  expect(description).toHaveValue('本次说明')
  expect(actions.close).not.toHaveBeenCalled()
  expect(model.invalidateLibrary).not.toHaveBeenCalled()
  expect(button('保存')).toBeEnabled()
})
