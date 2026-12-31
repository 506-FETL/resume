// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, expect, test, vi } from 'vitest'
import { QuickSaveVersionDialog } from '../quick-save-version-dialog'
import { ResumeHistoryVersionDropdown as Menu } from '../history-version-dropdown'

const io = vi.hoisted(() => ({
  create: vi.fn(),
  navigate: vi.fn(),
  refresh: vi.fn(),
  form: {
    manualSync: vi.fn(),
    pendingChanges: false,
    syncError: null as string | null,
    currentResumeId: 'r',
    isInitialized: true,
    documentParentResumeId: null as string | null,
  },
  session: { resumeId: 'r', role: null as string | null },
  current: { resumeId: 'r', setCurrentResume: vi.fn() },
}))

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('react-router-dom', () => ({ useNavigate: () => io.navigate }))

vi.mock('@/modules/collaboration/store/session', () => ({
  useCollaborationStore: (select: (s: typeof io.session) => unknown) =>
    select(io.session),
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: (select: (s: typeof io.current) => unknown) => select(io.current),
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: Object.assign(
    (select: (s: typeof io.form) => unknown) => select(io.form),
    { getState: () => io.form },
  ),
}))

vi.mock('@/modules/resume/adapters/history/commands', () => ({
  createNextResumeVersion: io.create,
}))

vi.mock('@/modules/resume/library/store/library/queries', () => ({
  cachedResume: (_owner: string, id: string) =>
    id === 'parent' ? { type: 'modern' } : undefined,
}))

vi.mock('@/modules/identity/store/account', () => ({
  accountIdentity: { getState: () => ({ userId: 'user' }) },
}))

vi.mock(
  '@/modules/optimization/flows/components/jd-variant/hooks/use-lineage',
  () => ({
    useVariantLineage: () => ({
      loading: false,
      error: null,
      tree: {},
      refresh: io.refresh,
    }),
  }),
)

vi.mock(
  '@/modules/optimization/flows/components/jd-variant/components/lineage-tree',
  () => ({
    VariantLineagePath: () => <div>父版本</div>,
  }),
)

vi.mock(
  '@/modules/optimization/flows/components/jd-variant/components/lineage-dialog',
  () => ({
    VariantLineageTreeDialog: ({
      open,
      onOpen,
    }: {
      open: boolean
      onOpen: (id: string) => void
    }) =>
      open ? (
        <button onClick={() => onOpen('parent')}>打开源简历</button>
      ) : null,
  }),
)

const { form, current } = io
const close = vi.fn()
const save = () => screen.getByRole('button', { name: '保存版本' })

const open = () =>
  render(<QuickSaveVersionDialog resumeId='r' open onOpenChange={close} />)

const trigger = () => screen.getByRole('button', { name: '历史版本' })

beforeEach(() => {
  vi.resetAllMocks()
  current.resumeId = 'r'
  io.session.role = null
  io.create.mockResolvedValue({ versionId: 4, replayed: false })

  Object.assign(form, {
    currentResumeId: 'r',
    documentParentResumeId: null,
    isInitialized: true,
    pendingChanges: false,
    syncError: null,
  })
})

test('保存新版本前等待同步，期间拒绝重复提交，成功后关闭弹窗', async () => {
  form.pendingChanges = true

  let finish!: () => void

  form.manualSync.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = () => {
          form.pendingChanges = false
          resolve(undefined)
        }
      }),
  )

  open()

  const name = await screen.findByRole('textbox')

  fireEvent.change(name, { target: { value: '  投递版  ' } })
  fireEvent.click(save())
  fireEvent.submit(name.closest('form')!)
  expect(form.manualSync).toHaveBeenCalledOnce()
  expect(io.create).not.toHaveBeenCalled()
  expect(name).toBeDisabled()

  await act(async () => {
    finish()
  })

  expect(io.create).toHaveBeenCalledExactlyOnceWith(
    'r',
    '投递版',
    expect.any(String),
  )

  expect(close).toHaveBeenCalledWith(false)
})

test('同步未完成或创建失败时保留输入，空白名称按默认版本保存', async () => {
  form.pendingChanges = true
  open()

  const name = await screen.findByRole('textbox')

  fireEvent.change(name, { target: { value: '  ' } })
  fireEvent.click(save())
  await waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
  expect(io.create).not.toHaveBeenCalled()
  form.pendingChanges = false
  io.create.mockRejectedValueOnce(Error('创建失败'))
  fireEvent.click(save())
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('创建失败'))
  expect(name).toHaveValue('  ')
  expect(close).not.toHaveBeenCalled()
  fireEvent.click(save())
  await waitFor(() => expect(close).toHaveBeenCalledWith(false))
  expect(io.create).toHaveBeenLastCalledWith('r', null, expect.any(String))
  expect(io.create.mock.calls[1]).toEqual(io.create.mock.calls[0])
})

test('离线、历史审阅和未初始化时禁用版本入口，恢复后可以跳转', async () => {
  const user = userEvent.setup()

  current.resumeId = 'local-r'

  const { rerender } = render(<Menu />)

  expect(trigger()).toBeDisabled()
  current.resumeId = 'r'
  io.session.role = null
  rerender(<Menu reviewActive />)
  expect(trigger()).toBeDisabled()
  form.isInitialized = false
  rerender(<Menu />)
  expect(trigger()).toBeDisabled()
  form.isInitialized = true
  rerender(<Menu />)
  await user.click(trigger())
  await user.click(await screen.findByText('查看历史版本'))
  expect(io.navigate).toHaveBeenCalledWith('/history')
})

test('协作期间只禁止切换工作版本，仍可浏览历史', async () => {
  const user = userEvent.setup()

  io.session.role = 'host'
  render(<Menu />)
  await user.click(trigger())

  const quick = await screen.findByRole('menuitem', { name: /快速保存/ })

  expect(quick).toHaveAttribute('aria-disabled', 'true')
  await user.click(screen.getByText('查看历史版本'))
  expect(io.navigate).toHaveBeenCalledWith('/history')
})

test('快速保存对话框随当前目标变化关闭', async () => {
  const user = userEvent.setup()
  const { rerender } = render(<Menu />)

  await user.click(trigger())
  await user.click(await screen.findByText('快速保存'))

  expect(
    await screen.findByRole('dialog', { name: '快速保存版本' }),
  ).toBeVisible()

  current.resumeId = 'new'
  rerender(<Menu />)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(io.create).not.toHaveBeenCalled()
})

test('派生简历可以从完整关系中切换到原简历并沿用模板类型', async () => {
  const user = userEvent.setup()

  form.documentParentResumeId = 'parent'
  render(<Menu />)
  await user.click(trigger())
  await user.click(await screen.findByText('查看派生关系'))
  await user.click(await screen.findByText('查看完整派生关系'))
  await user.click(await screen.findByText('打开源简历'))
  expect(current.setCurrentResume).toHaveBeenCalledWith('parent', 'modern')
  expect(io.navigate).toHaveBeenCalledWith('/resume/editor')
})

test('快捷保存重试确认旧操作时提示已保存，不宣称已创建新版本', async () => {
  io.create.mockResolvedValueOnce({ versionId: 4, replayed: true })
  open()
  fireEvent.click(save())
  await waitFor(() => expect(close).toHaveBeenCalledWith(false))

  expect(toast.success).toHaveBeenCalledExactlyOnceWith(
    '此前已保存该版本，请核对历史记录',
  )
})
