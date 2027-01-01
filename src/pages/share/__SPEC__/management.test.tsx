// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { focusManager } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { share, version } from '@/modules/share/flows/__SPEC__/fixtures'
import useShareStore, {
  managementQueries,
  preloadManagement,
} from '@/modules/share/store'
import QueryProvider from '@/lib/data/query-provider'
import type { ShareManagementPage } from '@/modules/share/contracts/management'
import { cardsKey } from '@/modules/share/store/data/management'
import Management from '../index'

const {
  page,
  counts,
  options,
  toast,
  view,
  create,
  toggle,
  width,
  remove,
  archive,
} = vi.hoisted(() => ({
  page: vi.fn(),
  counts: vi.fn(),
  options: vi.fn(),
  view: vi.fn(),
  create: vi.fn(),
  toggle: vi.fn(),
  width: { value: 450 },
  remove: vi.fn(),
  archive: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('@/modules/identity/store', () => {
  const user = { currentUser: { id: 'owner' } }

  return {
    default: Object.assign((read: (s: object) => unknown) => read(user), {
      getState: () => user,
      subscribe: vi.fn(),
    }),
  }
})

vi.mock('@/modules/share/contracts/management', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/modules/share/contracts/management')
  >()),
  SHARE_PAGE_SIZE: 2,
}))

vi.mock('@/modules/share/adapters/supabase/management', () => ({
  readShareManagementCounts: counts,
  readShareManagementPage: page,
}))

vi.mock('@/modules/resume/contracts/catalog-options', () => ({
  SHARE_OPTION_PAGE_SIZE: 2,
}))

vi.mock('@/modules/resume/adapters/supabase/catalog/share', () => ({
  listShareResumeOptions: options,
  listShareVersionOptions: async () => [version],
}))

vi.mock('@/modules/share/adapters/view-service', () => ({
  fetchSharedResume: view,
}))

vi.mock('@/modules/share/adapters/supabase/records', () => ({
  listResumeShares: vi.fn(),
}))

vi.mock('@/modules/share/flows/publication/create', () => ({
  createResumeShareRelease: create,
}))

vi.mock('@/modules/share/adapters/supabase/owner-actions', () => ({
  setResumeShareActive: toggle,
  updateResumeShareSettings: vi.fn(),
  deleteResumeShare: remove,
  archiveResumeShare: archive,
}))

vi.mock('sonner', () => ({ toast }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('react-use-measure', () => ({
  default: () => [null, { width: width.value }, () => {}],
}))

vi.mock('@/modules/tracker/store/job-context', () => ({
  useJobContextStore: () => null,
}))

const row = {
  ...share,
  id: 'second',
  token: 'other-token',
  label: '内部',
  has_password: true,
}

const cards = { groups: {}, shares: [share, row], total: 3 }

const summary = {
  counts: { all: 3, active: 3, inactive: 0, archived: 0, expired: 0 },
  hasResumes: true,
  overview: { total: 3, active: 3, views: 4 },
}

const state = useShareStore.getState
const writeText = vi.fn()
const opened = vi.fn()
const scroll = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  client.clear()
  useShareStore.setState(useShareStore.getInitialState(), true)
  page.mockResolvedValue(cards)
  counts.mockResolvedValue(summary)
  view.mockResolvedValue({ unavailable: true })
  options.mockResolvedValue([{ resume_id: 'resume', display_name: '开发简历' }])
  toggle.mockResolvedValue({ is_active: false, settings_revision: 2 })

  archive.mockResolvedValue({
    ...row,
    is_active: false,
    archivedAt: row.updated_at,
    settings_revision: 2,
  })

  width.value = 450
  vi.stubGlobal('open', opened)

  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  })

  Object.assign(Element.prototype, {
    scrollTo: scroll,
    getAnimations: () => [],
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, 'scrollTo')
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
  Reflect.deleteProperty(navigator, 'clipboard')
})

async function click(name: string | RegExp, role = 'button') {
  const button = await screen.findByRole(role, { name }, { timeout: 2200 })

  fireEvent.click(button)

  return button
}

async function show() {
  const app = render(
    <MemoryRouter>
      <Management />
    </MemoryRouter>,
    { wrapper: QueryProvider },
  )

  await screen.findByRole('article', { name: /开发简历 · 评审/ })

  return app
}

test('预取和挂载共用卡片和统计查询，单独刷新统计不重取卡片', async () => {
  preloadManagement(state())
  await show()
  expect(page).toHaveBeenCalledOnce()
  expect(counts).toHaveBeenCalledOnce()

  act(() => state().invalidateManagement({ cards: false }))
  await waitFor(() => expect(counts).toHaveBeenCalledTimes(2))
  expect(page).toHaveBeenCalledOnce()
})

test('返回管理页时按缓存时效刷新列表和统计，离开时关闭创建框', async () => {
  const app = await show()
  const { cards: query, stats } = managementQueries(state())
  const old = { updatedAt: Date.now() - 60_000 }

  act(() => {
    client.setQueryData(query.queryKey, cards, old)
    client.setQueryData(stats.queryKey, summary, old)
    focusManager.setFocused(false)
    focusManager.setFocused(true)
  })

  await waitFor(() => expect(counts).toHaveBeenCalledTimes(2))
  expect(page).toHaveBeenCalledTimes(2)
  focusManager.setFocused(undefined)
  act(() => state().setCreateDialogOpen(true))
  app.unmount()
  expect(state().createDialogOpen).toBe(false)
})

test('分享管理初次列表和统计可独立重试，刷新失败保留已有链接，离开后停止管理读取', async () => {
  page.mockRejectedValueOnce(new Error('离线'))
  counts.mockRejectedValueOnce(new Error('统计错误'))

  const app = render(
    <MemoryRouter>
      <Management />
    </MemoryRouter>,
    { wrapper: QueryProvider },
  )

  await screen.findByText('离线')
  await click('重试统计')
  await screen.findByText('3 个链接')
  await click('重试')
  await screen.findByRole('article', { name: /开发简历 · 评审/ })
  page.mockRejectedValueOnce(new Error('刷新断开'))
  act(() => state().invalidateManagement())
  await screen.findByText(/分享链接刷新失败/)
  expect(screen.getAllByRole('article')).toHaveLength(2)
  await click('重试')
  await waitFor(() => expect(screen.queryByText(/分享链接刷新失败/)).toBeNull())
  app.unmount()
  page.mockClear()
  counts.mockClear()
  await state().invalidateManagement()
  expect(page).not.toHaveBeenCalled()
  expect(counts).not.toHaveBeenCalled()
})

test('翻页先聚焦页码再滚动到顶部，输入法组字期间不提交查询，搜索、清空和重置回到第一页', async () => {
  await show()
  await click('下一页分享')
  expect(scroll).toHaveBeenCalledWith({ top: 0 })
  await screen.findByText(/第 2 \/ 2 页/)
  expect(page).toHaveBeenLastCalledWith(expect.objectContaining({ p_page: 2 }))
  await click('上一页分享')

  const input = screen.getByLabelText('搜索分享链接')

  fireEvent.compositionStart(input)
  fireEvent.change(input, { target: { value: ' 内部 ' } })
  expect(state().pageKeyword).toBe('')
  fireEvent.compositionEnd(input)
  await waitFor(() => expect(state().pageKeyword).toBe('内部'))
  await click('清空搜索')
  expect(input).toHaveFocus()
  await click(/按分享状态筛选/, 'combobox')
  page.mockResolvedValueOnce({ ...cards, shares: [], total: 0 })
  await click(/已归档/, 'option')
  await screen.findByText('没有匹配的分享链接')
  await click('清空筛选')
  expect(input).toHaveFocus()
  expect(state().statusFilter).toBe('all')
  await click(/筛选简历/)
  await click('开发简历', 'option')
  expect(state().resumeFilters).toEqual(['resume'])
  await click('清空选择')
  expect(state().resumeFilters).toEqual([])
  fireEvent.keyDown(document, { key: 'Escape' })
  act(() => state().setStatusFilter('active'))
  await click('重置筛选')
  expect(state().statusFilter).toBe('all')
  expect(input).toHaveFocus()
})

test('分栏访客预览用刷新读取，切换受保护分享会终止旧请求且不读取受保护正文', async () => {
  width.value = 1100
  await show()
  await vi.dynamicImportSettled()
  await screen.findByText('分享链接已失效')

  expect(view).toHaveBeenCalledWith(
    share.token,
    undefined,
    expect.objectContaining({ refresh: true }),
  )

  const signal = view.mock.calls[0][2].signal
  const second = await click(/内部.*开发简历/)

  await screen.findByText('此链接需要密码')
  expect(second).toHaveAttribute('aria-current', 'true')
  expect(signal.aborted).toBe(true)
  expect(view).toHaveBeenCalledOnce()
  fireEvent.click(second)
  expect(second).toHaveAttribute('aria-expanded', 'false')
  await click(/评审.*开发简历/)
  await waitFor(() => expect(view).toHaveBeenCalledTimes(2))
})

test('创建分享先选云端简历，创建失败保留输入，重试成功后列表读回新链接', async () => {
  await show()
  await click('新建分享')
  await screen.findByText('选择简历')
  expect(screen.getByRole('button', { name: '创建分享' })).toBeDisabled()
  await click('选择简历', 'combobox')
  await click('开发简历', 'option')

  fireEvent.change(screen.getByLabelText('链接名称'), {
    target: { value: '校招' },
  })

  create
    .mockRejectedValueOnce(new Error('保存出错'))
    .mockResolvedValueOnce({ ...share, id: 'new', label: '校招' })

  await click('创建分享')
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('保存出错'))
  expect(screen.getByLabelText('链接名称')).toHaveValue('校招')

  page.mockResolvedValueOnce({
    ...cards,
    shares: [{ ...share, id: 'new', label: '校招' }, share],
  })

  await click('创建分享')
  await screen.findByRole('article', { name: /开发简历 · 校招/ })

  expect(create).toHaveBeenLastCalledWith(
    'resume',
    { selection: { kind: 'current' }, displayName: '开发简历' },
    expect.objectContaining({ label: '校招', purpose: 'review' }),
    expect.objectContaining({
      ownerId: 'owner',
      invalidateVersions: expect.any(Function),
    }),
  )

  expect(state().createDialogOpen).toBe(false)
})

test('折叠行复制失败可重试，展开行可预览、编辑，关闭链接失败后仍可再次操作', async () => {
  await show()

  const copy = within(screen.getByRole('article', { name: /内部/ })).getByRole(
    'button',
    { name: '复制链接' },
  )

  writeText.mockRejectedValueOnce(new Error('禁止'))
  fireEvent.click(copy)

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining('复制失败'),
    ),
  )

  fireEvent.click(copy)
  await screen.findByRole('button', { name: '链接已复制' })
  expect(screen.queryByRole('dialog')).toBeNull()

  expect(writeText).toHaveBeenCalledWith(
    location.origin + '/share/view/' + row.token,
  )

  await click('打开分享页：评审')

  expect(opened).toHaveBeenCalledWith(
    location.origin + '/share/view/' + share.token,
    '_blank',
    'noopener,noreferrer',
  )

  await click('编辑设置')
  await screen.findByRole('button', { name: '保存设置' })
  expect(state().settingsShareId).toBe(share.id)
  act(() => state().closeSettingsDialog())
  toggle.mockRejectedValueOnce(new Error('离线'))

  for (const feedback of [toast.error, toast.success]) {
    const more = await screen.findByRole('button', { name: '更多操作：评审' })

    fireEvent.keyDown(more, { key: 'Enter' })
    await click('关闭链接', 'menuitem')

    await waitFor(() =>
      expect(feedback).toHaveBeenCalledWith(
        feedback === toast.error ? '操作失败' : '链接已关闭',
      ),
    )
  }

  expect(toggle).toHaveBeenCalledWith(share, false)
})

test.each(['归档分享', '永久删除', '更换分享版本', '编辑设置'])(
  '菜单关闭后再打开 %s 对应弹窗',
  async (name) => {
    await show()

    const more = screen.getByRole('button', { name: '更多操作：内部' })

    fireEvent.keyDown(more, { key: 'Enter' })
    await click(name, 'menuitem')

    if (name === '更换分享版本') {
      await screen.findByRole('button', { name: '发布所选版本' })
      expect(state().versionShareId).toBe(row.id)
    } else if (name === '编辑设置') {
      await screen.findByRole('button', { name: '保存设置' })
      expect(state().settingsShareId).toBe(row.id)
    } else {
      if (name === '永久删除')
        page.mockResolvedValueOnce({ ...cards, shares: [share], total: 2 })

      await click(name === '归档分享' ? '确认归档' : '永久删除')

      await waitFor(() =>
        expect(name === '归档分享' ? archive : remove).toHaveBeenCalledWith(
          row.id,
          row.settings_revision,
        ),
      )

      if (name === '归档分享') {
        const card = await screen.findByRole('article', { name: /内部/ })

        await within(card).findByText('已归档')

        expect(
          client
            .getQueryData<ShareManagementPage>(cardsKey('owner', state()))
            ?.shares.find((item) => item.id === row.id),
        ).toMatchObject({
          is_active: false,
          archivedAt: row.updated_at,
          settings_revision: 2,
        })

        return
      }

      await waitFor(() =>
        expect(screen.queryByRole('article', { name: /内部/ })).toBeNull(),
      )
    }
  },
)
