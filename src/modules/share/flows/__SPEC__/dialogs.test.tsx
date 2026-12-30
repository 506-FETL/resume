// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  ShareChangeUnconfirmed,
  SharePasswordRequired,
  SharePublishTimeout,
  ShareSettingsConflict,
} from '@/modules/share/contracts/publication'
import { bindReleaseCreation } from '@/modules/share/application/create-release'
import {
  context,
  creationPorts,
  source,
} from '@/modules/share/application/__SPEC__/fixtures'
import QueryProvider from '@/lib/data/query-provider'
import { clearOptionPages } from '@/modules/resume/flows/options/pages'
import ArchiveDialog from '../components/archive-dialog'
import DeleteDialog from '../components/delete-dialog'
import SettingsDialog from '../components/settings-dialog'
import VersionDialog from '../components/version-dialog'
import {
  checkShareVersionOption,
  getDeletedSelection,
} from '../components/version-dialog/source-option'
import QuickDialog from '../components/quick-dialog'
import { LinkRow } from '../components/quick-dialog/link-row'
import {
  buildShareUrl,
  formatShareUrlForDisplay,
  toVersionDialogSelection,
} from '@/modules/share/flows/presentation'
import { fixed, share, version } from './fixtures'

const { state, toast, check, list, resolve } = vi.hoisted(() => ({
  state: {
    archive: vi.fn(),
    remove: vi.fn(),
    updateSettings: vi.fn(),
    publishRelease: vi.fn(),
    setActive: vi.fn(),
    closeArchiveDialog: vi.fn(),
    closeDeleteDialog: vi.fn(),
    closeSettingsDialog: vi.fn(),
    closeVersionDialog: vi.fn(),
    openArchiveDialog: vi.fn(),
    openDeleteDialog: vi.fn(),
    openSettingsDialog: vi.fn(),
    openVersionDialog: vi.fn(),
    closeDialog: vi.fn(),
    createRelease: vi.fn(),
    loadDialogShares: vi.fn(),
    shares: [] as object[],
    pendingShareIds: [] as string[],
    versionDialogOpen: false,
    settingsDialogOpen: false,
    archiveDialogOpen: false,
    deleteDialogOpen: false,
    archiveShareId: 'link',
    deleteShareId: 'link',
    versionShareId: 'link',
    settingsShareId: 'link',
    target: { resumeId: 'resume', resumeName: '开发简历' },
    dialogLoading: false,
    dialogError: '暂时读取失败',
  },
  toast: { error: vi.fn(), success: vi.fn() },
  check: vi.fn(),
  list: vi.fn(),
  resolve: vi.fn(),
}))

vi.mock('@/modules/share/store/quick-dialog', () => ({
  default: Object.assign(
    (select: (value: object) => unknown) => select(state),
    { getState: () => state },
  ),
}))

vi.mock('@/modules/share/store', () => ({
  readShareGeneration: () => 1,
  useDialogShares: () => state,
  useCurrentShare: (id: string) =>
    state.shares.find((row) => (row as { id: string }).id === id) ?? null,
  default: Object.assign(
    (select: (value: object) => unknown) => select(state),
    { getState: () => state },
  ),
}))

vi.mock('@/modules/resume/contracts/catalog-options', () => ({
  SHARE_OPTION_PAGE_SIZE: 2,
}))

vi.mock('@/modules/resume/adapters/supabase/catalog/share', () => ({
  getShareVersionOption: check,
  listShareVersionOptions: list,
}))

vi.mock('@/modules/share/flows/publication/source', () => ({
  resolveResumeShareRelease: resolve,
}))

vi.mock('@/modules/tracker/store/job-context', () => ({
  useJobContextStore: {
    getState: () => ({ context: { resumeId: 'resume', id: 'job' } }),
  },
}))

vi.mock('sonner', () => ({ toast }))

vi.mock('@/modules/identity/store', () => ({
  default: Object.assign(
    (select: (s: object) => unknown) =>
      select({ currentUser: { id: 'owner' }, accountRevision: 1 }),
    { subscribe: vi.fn() },
  ),
}))

beforeEach(() => {
  vi.clearAllMocks()
  state.shares = [share]
  state.versionDialogOpen = false
  state.archiveDialogOpen = false
  state.deleteDialogOpen = false
  state.settingsDialogOpen = false
  state.pendingShareIds = []
  check.mockResolvedValue(version)
  list.mockResolvedValue([version])
  resolve.mockResolvedValue('saved-current')
})

afterEach(() => {
  cleanup()
  clearOptionPages()
  Reflect.deleteProperty(navigator, 'clipboard')
})

async function click(name: string | RegExp, role = 'button') {
  fireEvent.click(await screen.findByRole(role, { name }))
}

function CurrentPath() {
  return <output>{useLocation().pathname}</output>
}

test('快速分享已有链接读取失败可重试，正式投递切换固定版本，单独开启评论并保存后重置', async () => {
  render(
    <MemoryRouter>
      <QuickDialog getSnapshot={vi.fn()} />
      <CurrentPath />
    </MemoryRouter>,
    { wrapper: QueryProvider },
  )

  await click('重试')
  expect(state.loadDialogShares).toHaveBeenCalledWith('resume')
  await click('正式投递', 'radio')

  expect(screen.getByRole('combobox')).toHaveAccessibleName(
    '分享版本：固定版本 · 最新云端内容',
  )

  await click('允许评论', 'switch')
  await click('显示手机号', 'switch')
  await click(/需要访问密码/, 'switch')
  await click('生成分享链接')
  expect(await screen.findByText('请输入访问密码')).toBeInTheDocument()
  expect(state.createRelease).not.toHaveBeenCalled()

  const password = screen.getByLabelText('访问密码')

  fireEvent.change(password, { target: { value: '  本地样例  ' } })
  await click('显示访问密码')
  expect(password).toHaveAttribute('type', 'text')
  await click('隐藏访问密码')
  expect(password).toHaveAttribute('type', 'password')

  fireEvent.change(screen.getByLabelText('链接名称'), {
    target: { value: '  校招  ' },
  })

  state.createRelease
    .mockRejectedValueOnce(new Error('提交失败'))
    .mockResolvedValueOnce(undefined)

  await click('生成分享链接')
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('提交失败'))
  expect(password).toHaveValue('  本地样例  ')
  await click('生成分享链接')

  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith('分享链接已生成'),
  )

  expect(state.createRelease).toHaveBeenCalledWith(
    'resume',
    {
      selection: { kind: 'current' },
      displayName: '开发简历',
      getCurrentSource: expect.any(Function),
    },
    {
      purpose: 'application',
      showPhone: false,
      showEmail: true,
      allowComments: true,
      password: '本地样例',
      expiresAt: null,
      jobId: 'job',
      label: '校招',
    },
  )

  expect(screen.getByRole('radio', { name: '请人审阅' })).toBeChecked()
  expect(screen.getByLabelText('链接名称')).toHaveValue('')
  await click(/分享管理/)
  expect(state.closeDialog).toHaveBeenCalledOnce()
  expect(screen.getByText('/share')).toBeInTheDocument()
})

test('复制完整链接与展示短地址分开，管理操作指向该分享，归档后无法再次启用', async () => {
  const writeText = vi
    .fn()
    .mockRejectedValueOnce(new Error('受限'))
    .mockResolvedValueOnce(undefined)

  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })

  const { rerender } = render(<LinkRow share={share} busy={false} />)

  expect(
    screen.getByText(formatShareUrlForDisplay(buildShareUrl(share.token))),
  ).toBeInTheDocument()

  await click('复制链接')

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith('复制失败，请手动复制链接'),
  )

  await click('复制链接')

  expect(writeText).toHaveBeenCalledWith(
    location.origin + '/share/view/' + share.token,
  )

  await click(/启用或关闭/, 'switch')
  expect(state.setActive).toHaveBeenCalledWith(share, false)

  for (const [label, open] of [
    ['编辑设置', state.openSettingsDialog],
    ['更换分享版本', state.openVersionDialog],
    ['归档', state.openArchiveDialog],
    ['永久删除', state.openDeleteDialog],
  ] as const) {
    await click(label)
    expect(open).toHaveBeenCalledWith('link')
  }

  rerender(
    <LinkRow share={{ ...share, archivedAt: share.created_at }} busy={false} />,
  )

  expect(screen.getByRole('switch')).toBeDisabled()
  expect(screen.getByRole('button', { name: '更换分享版本' })).toBeDisabled()
})

test.each(['archive', 'delete'])(
  '确认 %s 时区分失败与成功，提交中禁止再次确认',
  async (kind) => {
    const archive = kind === 'archive'

    state.archiveDialogOpen = archive
    state.deleteDialogOpen = !archive

    const action = archive ? state.archive : state.remove
    const name = archive ? '确认归档' : '永久删除'
    const Dialog = archive ? ArchiveDialog : DeleteDialog

    state.pendingShareIds = ['link']

    const { rerender } = render(<Dialog />, { wrapper: QueryProvider })

    expect(screen.getByRole('button', { name: '加载中' + name })).toBeDisabled()
    state.pendingShareIds = []
    rerender(<Dialog />)

    action
      .mockRejectedValueOnce(new Error('失败'))
      .mockResolvedValueOnce(undefined)

    await click(name)

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        archive ? '归档失败' : '删除失败',
      ),
    )

    await click(name)

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        archive ? '分享已归档' : '分享链接已永久删除',
      ),
    )

    expect(action).toHaveBeenCalledWith(share)
  },
)

test('编辑分享设置携带原始记录，保留原过期时刻并允许独立关闭联系方式', async () => {
  const expires = '2035-07-01T06:12:00Z'

  state.settingsDialogOpen = true
  state.shares = [{ ...share, expires_at: expires }]
  render(<SettingsDialog />)
  expect(screen.getByRole('button', { name: '保存设置' })).toBeDisabled()
  await click('显示邮箱', 'switch')
  await click(/需要访问密码/, 'switch')
  await click('保存设置')
  expect(await screen.findByText('请输入访问密码')).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('访问密码'), {
    target: { value: ' 本地测试 ' },
  })

  state.updateSettings
    .mockRejectedValueOnce(new SharePasswordRequired())
    .mockRejectedValueOnce(new Error('失败'))
    .mockResolvedValueOnce(undefined)

  await click('保存设置')

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      '请先在编辑设置中设置访问密码，再启用链接',
    ),
  )

  expect(screen.getByLabelText('访问密码')).toHaveValue(' 本地测试 ')
  await click('保存设置')
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('保存设置失败'))
  await click('保存设置')

  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith('分享设置已更新'),
  )

  expect(state.updateSettings).toHaveBeenCalledWith(
    { ...share, expires_at: expires },
    {
      expiresAt: expires,
      label: '评审',
      showPhone: false,
      showEmail: false,
      allowComments: true,
      password: '本地测试',
    },
  )
})

test('设置弹窗打开后收到新修订，提交仍绑定原记录，冲突后关闭且不显示成功', async () => {
  state.settingsDialogOpen = true

  const { rerender } = render(<SettingsDialog />)

  await click('显示邮箱', 'switch')
  state.shares = [{ ...share, settings_revision: 2, label: '另一窗口已改名' }]
  rerender(<SettingsDialog />)

  const conflict = new ShareSettingsConflict()

  state.updateSettings.mockRejectedValueOnce(conflict)
  await click('保存设置')

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(conflict.message),
  )

  expect(state.updateSettings).toHaveBeenCalledExactlyOnceWith(
    share,
    expect.objectContaining({ label: share.label, showEmail: false }),
  )

  expect(state.closeSettingsDialog).toHaveBeenCalledOnce()
  expect(toast.success).not.toHaveBeenCalled()
})

test.each([new ShareChangeUnconfirmed(), new SharePublishTimeout()])(
  '发布结果未确认时退出旧修订弹窗，先核实链接状态（%s）',
  async (error) => {
    state.versionDialogOpen = true
    state.publishRelease.mockRejectedValueOnce(error)

    render(<VersionDialog getCurrentSnapshot={vi.fn()} />, {
      wrapper: QueryProvider,
    })

    await click('发布所选版本')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(error.message))
    expect(state.closeVersionDialog).toHaveBeenCalledOnce()
    expect(toast.success).not.toHaveBeenCalled()
  },
)

test('检查原版本失败可重试，确认已删除后禁用发布，重新选择其他版本后可发布', async () => {
  state.versionDialogOpen = true
  check.mockRejectedValueOnce(new Error('未确认')).mockResolvedValueOnce(null)

  list.mockResolvedValueOnce([
    { ...version, id: 13, version_no: 5, version_name: '新投递版' },
  ])

  render(<VersionDialog getCurrentSnapshot={vi.fn()} />, {
    wrapper: QueryProvider,
  })

  await click('重试')
  await screen.findByText(/原历史版本已删除/)
  expect(screen.getByRole('button', { name: '发布所选版本' })).toBeDisabled()
  await click(/分享版本/, 'combobox')
  await click(/新投递版/, 'option')
  await click('发布所选版本')

  await waitFor(() =>
    expect(state.publishRelease).toHaveBeenCalledWith(share, 'saved-current'),
  )

  expect(resolve).toHaveBeenCalledWith(
    expect.objectContaining({ selection: { kind: 'history', versionId: 13 } }),
  )

  expect(state.closeVersionDialog).toHaveBeenCalledOnce()
})

test('提交时版本刚被删除，重新核对后保留对话框并停止重复提交', async () => {
  state.versionDialogOpen = true
  check.mockResolvedValueOnce(version).mockResolvedValueOnce(null)
  state.publishRelease.mockRejectedValueOnce(new Error('已删除'))

  render(<VersionDialog getCurrentSnapshot={vi.fn()} />, {
    wrapper: QueryProvider,
  })

  await click('发布所选版本')

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith('所选历史版本已删除，请重新选择'),
  )

  expect(state.closeVersionDialog).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: '发布所选版本' })).toBeDisabled()
})

test('版本检查只合并相同账户同目标的在途请求，删除后可用里程碑回退标签', async () => {
  const first = checkShareVersionOption('user', 'resume', 12)

  expect(checkShareVersionOption('user', 'resume', 12)).toBe(first)
  await checkShareVersionOption('other', 'resume', 12)
  await first
  await checkShareVersionOption('user', 'resume', 12)
  expect(check).toHaveBeenCalledTimes(3)

  expect(getDeletedSelection(12, version, share)).toEqual(
    toVersionDialogSelection({ ...fixed, versionId: null }),
  )

  expect(getDeletedSelection(99, null, share)).toBeNull()
})

test('快速分享超时后重试会准备最新快照，沿用操作号避免重复创建', async () => {
  const ports = creationPorts()
  const create = bindReleaseCreation(ports)
  const scope = context()
  const getSnapshot = vi.fn(async () => source)

  ports.insert.mockRejectedValueOnce(new Error('回执丢失'))

  state.createRelease.mockImplementation((id, input, options) =>
    create(id, input, options, scope),
  )

  render(
    <MemoryRouter>
      <QuickDialog getSnapshot={getSnapshot} />
    </MemoryRouter>,
    { wrapper: QueryProvider },
  )

  await click('正式投递', 'radio')
  await click('生成分享链接')
  expect(await screen.findByText(/尚未确认创建结果/)).toBeVisible()
  await click('生成分享链接')

  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith('分享链接已生成'),
  )

  expect(getSnapshot).toHaveBeenCalledTimes(2)

  expect(ports.insert).toHaveBeenCalledTimes(2)

  expect(ports.insert.mock.calls[1][2].operationId).toBe(
    ports.insert.mock.calls[0][2].operationId,
  )
})
