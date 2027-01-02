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
import type { ReactNode } from 'react'
import { ShareDialogRowsContext } from '../hooks/use-share-dialog-snapshot'
import QueryProvider from '@/lib/data/query-provider'
import { workspaceQueryClient } from '@/lib/data/query-client'
import ArchiveDialog from '../components/archive-dialog'
import DeleteDialog from '../components/delete-dialog'
import SettingsDialog from '../components/settings-dialog'
import VersionDialog from '../components/version-dialog'
import QuickDialog from '../components/quick-dialog'
import { LinkRow } from '../components/quick-dialog/link-row'
import {
  buildShareUrl,
  formatShareUrlForDisplay,
} from '@/modules/share/flows/presentation'
import { fixed, share, version } from './fixtures'

const { state, toast, list, resolve } = vi.hoisted(() => ({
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
    shares: [] as (typeof share)[],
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
  useDialogShares: () => state,
  default: Object.assign(
    (select: (value: object) => unknown) => select(state),
    { getState: () => state },
  ),
}))

vi.mock('@/modules/resume/contracts/catalog-options', () => ({
  SHARE_OPTION_PAGE_SIZE: 2,
}))

vi.mock('@/modules/resume/adapters/supabase/catalog/share', () => ({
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
      select({ currentUser: { id: 'owner' } }),
    { subscribe: vi.fn() },
  ),
}))

function DialogRows({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <ShareDialogRowsContext value={state.shares}>
        {children}
      </ShareDialogRowsContext>
    </QueryProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  state.shares = [share]
  state.versionDialogOpen = false
  state.archiveDialogOpen = false
  state.deleteDialogOpen = false
  state.settingsDialogOpen = false
  state.pendingShareIds = []
  list.mockResolvedValue([version])
  resolve.mockResolvedValue('saved-current')
})

afterEach(() => {
  cleanup()
  workspaceQueryClient.clear()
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
    { wrapper: DialogRows },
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
      operationId: expect.any(String),
      label: '校招',
    },
  )

  expect(screen.getByRole('radio', { name: '请人审阅' })).toBeChecked()
  expect(screen.getByLabelText('链接名称')).toHaveValue('')
  await click(/分享管理/)
  expect(state.closeDialog).toHaveBeenCalledOnce()
  expect(screen.getByText('/share')).toBeInTheDocument()
})

test('弹窗打开后链接已过期，再点启用提示修改日期', async () => {
  const deadline = Date.now() + 60_000

  render(
    <LinkRow
      share={{
        ...share,
        is_active: false,
        expires_at: new Date(deadline).toISOString(),
      }}
      busy={false}
    />,
  )

  expect(screen.queryByText('已过期')).toBeNull()

  const clock = vi.spyOn(Date, 'now').mockReturnValue(deadline + 1)

  await click(/启用或关闭/, 'switch')
  clock.mockRestore()
  expect(toast.error).toHaveBeenCalledWith('链接已过期，请先修改到期日期')
  expect(state.setActive).not.toHaveBeenCalled()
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

    const { rerender } = render(<Dialog />, { wrapper: DialogRows })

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
  render(<SettingsDialog />, { wrapper: DialogRows })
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

  const { rerender } = render(<SettingsDialog />, { wrapper: DialogRows })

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
      wrapper: DialogRows,
    })

    await click('更新此链接')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(error.message))
    expect(state.closeVersionDialog).toHaveBeenCalledOnce()
    expect(toast.success).not.toHaveBeenCalled()
  },
)

test('老链接标记原版本已删除时禁用发布，重新选择其他版本后可发布', async () => {
  state.versionDialogOpen = true
  state.shares = [{ ...share, source: { ...fixed, versionId: null } }]

  list.mockResolvedValueOnce([
    { ...version, id: 13, version_no: 5, version_name: '新投递版' },
  ])

  render(<VersionDialog getCurrentSnapshot={vi.fn()} />, {
    wrapper: DialogRows,
  })

  await screen.findByText(/原历史版本已删除/)
  expect(screen.getByRole('button', { name: '更新此链接' })).toBeDisabled()
  await click(/分享版本/, 'combobox')
  await click(/新投递版/, 'option')
  await click('更新此链接')

  await waitFor(() =>
    expect(state.publishRelease).toHaveBeenCalledWith(
      state.shares[0],
      'saved-current',
    ),
  )

  expect(resolve).toHaveBeenCalledWith(
    expect.objectContaining({ selection: { kind: 'history', versionId: 13 } }),
  )

  expect(state.closeVersionDialog).toHaveBeenCalledOnce()
})

test('打开版本弹窗直接使用现有版本，发布失败不会额外探测版本状态', async () => {
  state.versionDialogOpen = true
  state.publishRelease.mockRejectedValueOnce(new Error('网络失败'))

  render(<VersionDialog getCurrentSnapshot={vi.fn()} />, {
    wrapper: DialogRows,
  })

  await click('更新此链接')
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('网络失败'))

  expect(state.closeVersionDialog).not.toHaveBeenCalled()
  expect(list).not.toHaveBeenCalled()
  expect(resolve).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: '更新此链接' })).toBeEnabled()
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
    { wrapper: DialogRows },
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

test('更新版本前显示链接名称及原链接访客的访问后果', async () => {
  state.versionDialogOpen = true

  render(<VersionDialog getCurrentSnapshot={vi.fn()} />, {
    wrapper: DialogRows,
  })

  const dialog = await screen.findByRole('dialog')

  const notice = screen.getByText(/原链接的访客/)

  expect(dialog).toContainElement(notice)
  expect(notice).toHaveTextContent('评审')
  expect(notice).toBeVisible()
  expect(notice).not.toHaveClass('sr-only')
  expect(screen.getByRole('button', { name: '更新此链接' })).toBeEnabled()
})
