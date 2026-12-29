// @vitest-environment jsdom
import { deferred } from '../../../../../tests/support/vitest/deferred'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import Edit from '../edit-resume-dialog'

const model = vi.hoisted(() => ({
  libraryGeneration: 0,
  invalidateLibraryUpdate: vi.fn(),
  updateResume: vi.fn(),
  libraryItems: [] as { resume_id: string; updated_at: string }[],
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

  Object.assign(model, { libraryGeneration: 0, libraryItems: [] })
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
    expect(model.updateResume).toHaveBeenCalledExactlyOnceWith('local-1', {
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
    expect(model.updateResume).toHaveBeenCalledExactlyOnceWith('r', {
      display_name: '回执',
      description: '',
      updated_at: 'v2',
    }),
  )
})

test('提交中切换账号不刷新新账号列表', async () => {
  actions.local.mockImplementation(async () => {
    model.libraryGeneration += 2

    return { display_name: '旧账户结果', updated_at: 'v2' }
  })

  render(<Edit {...props} resume={local} />)
  fireEvent.click(await screen.findByRole('button', { name: '保存' }))
  await waitFor(() => expect(actions.local).toHaveBeenCalledOnce())
  expect(model.updateResume).not.toHaveBeenCalled()
  expect(actions.close).not.toHaveBeenCalled()
  expect(model.invalidateLibraryUpdate).not.toHaveBeenCalled()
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

  await act(async () => pending.reject(Error('保存失败')))

  expect(name).not.toHaveAttribute('readonly')
  expect(description).not.toHaveAttribute('readonly')
  expect(name).toHaveValue('本次标题')
  expect(description).toHaveValue('本次说明')
  expect(actions.close).not.toHaveBeenCalled()
  expect(model.updateResume).not.toHaveBeenCalled()
  expect(button('保存')).toBeEnabled()
})

test('同一份简历关窗后重开，旧保存回执不能关闭新弹窗或结束新一轮保存', async () => {
  const first = deferred<{ display_name: string; updated_at: string }>()
  const second = deferred<{ display_name: string; updated_at: string }>()

  actions.local
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)

  const { rerender } = render(<Edit {...props} resume={local} />)
  const input = () => screen.getByRole('textbox', { name: /简历名称/ })

  edit(input(), '第一次修改')
  fireEvent.click(button('保存'))
  await waitFor(() => expect(actions.local).toHaveBeenCalledOnce())
  rerender(<Edit {...props} resume={local} open={false} />)
  rerender(<Edit {...props} resume={local} />)
  expect(input()).not.toHaveAttribute('readonly')
  edit(input(), '新一轮修改')
  fireEvent.click(button('保存'))
  await waitFor(() => expect(actions.local).toHaveBeenCalledTimes(2))

  await act(async () =>
    first.resolve({ display_name: '第一次修改', updated_at: 'v1' }),
  )

  expect(input()).toHaveValue('新一轮修改')
  expect(button('保存中...')).toBeDisabled()
  expect(model.updateResume).not.toHaveBeenCalled()
  expect(actions.close).not.toHaveBeenCalled()
  expect(toast.success).not.toHaveBeenCalled()

  await act(async () =>
    second.resolve({ display_name: '新一轮修改', updated_at: 'v2' }),
  )

  expect(model.updateResume).toHaveBeenCalledExactlyOnceWith('local-1', {
    display_name: '新一轮修改',
    description: '',
    updated_at: 'v2',
  })

  expect(actions.close).toHaveBeenCalledExactlyOnceWith(false)
})

test('同一简历已重开，旧回执只刷新列表，保留新输入', async () => {
  const first = deferred<{ display_name: string; updated_at: string }>()

  actions.local.mockReturnValueOnce(first.promise)

  const { rerender } = render(<Edit {...props} resume={local} />)
  const field = () => screen.getByRole('textbox', { name: /简历名称/ })

  edit(field(), '第一笔')
  fireEvent.click(button('保存'))
  await waitFor(() => expect(actions.local).toHaveBeenCalledOnce())
  rerender(<Edit {...props} resume={local} open={false} />)
  rerender(<Edit {...props} resume={local} />)
  edit(field(), '新草稿')

  await act(async () =>
    first.resolve({ display_name: '第一笔', updated_at: 'v1' }),
  )

  expect(field()).toHaveValue('新草稿')
  expect(actions.close).not.toHaveBeenCalled()
  expect(model.updateResume).not.toHaveBeenCalled()
  expect(toast.success).not.toHaveBeenCalled()

  rerender(<Edit {...props} resume={local} open={false} />)

  expect(model.invalidateLibraryUpdate).toHaveBeenCalledExactlyOnceWith(
    'local-1',
    'v1',
  )
})

test.each(['v1', 'v3'])(
  '编辑窗已关闭，旧回执只合入尚停在原版本的列表缓存 %s',
  async (version) => {
    const first = deferred<{ display_name: string; updated_at: string }>()

    actions.local.mockReturnValueOnce(first.promise)

    const source = { ...local, updated_at: 'v1' }

    model.libraryItems = [{ ...source, updated_at: version }]

    const { rerender } = render(<Edit {...props} resume={source} />)

    edit(screen.getByRole('textbox', { name: /简历名称/ }), '改名')
    fireEvent.click(button('保存'))
    await waitFor(() => expect(actions.local).toHaveBeenCalledOnce())
    rerender(<Edit {...props} resume={source} open={false} />)

    await act(async () =>
      first.resolve({ display_name: '改名', updated_at: 'v2' }),
    )

    expect(toast.success).not.toHaveBeenCalled()
    expect(actions.close).not.toHaveBeenCalled()

    if (version === 'v1') {
      expect(model.updateResume).toHaveBeenCalledExactlyOnceWith('local-1', {
        display_name: '改名',
        description: '',
        updated_at: 'v2',
      })
    } else {
      expect(model.updateResume).not.toHaveBeenCalled()

      expect(model.invalidateLibraryUpdate).toHaveBeenCalledExactlyOnceWith(
        'local-1',
        'v2',
      )
    }
  },
)
