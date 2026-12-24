// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import type { ResumeItem } from '@/store/resume-library/items/item'
import ResumeCard from '..'

const api = vi.hoisted(() => ({
  currentUser: { id: 'u' },
  setCurrentResume: vi.fn(),
  openDialog: vi.fn(),
  download: vi.fn(),
  prepare: vi.fn(),
  menu: vi.fn(),
  bind: vi.fn(),
  context: { id: 'j', userId: 'u', resumeId: 'old' },
  setContext: vi.fn(),
  libraryParents: {} as Record<string, ResumeItem | null>,
  libraryParentErrors: {} as Record<string, string>,
  loadLibraryParents: vi.fn(),
  openDeriveFor: vi.fn(),
  tasks: { r: { phase: 'success' } },
  clearTask: vi.fn(),
  select: vi.fn(),
}))

vi.mock('@/store/resume-library', () => ({
  default: Object.assign((select: (s: typeof api) => unknown) => select(api), {
    getState: () => api,
  }),
}))

vi.mock('@/store/user', () => ({
  default: (select: (s: typeof api) => unknown) => select(api),
}))

vi.mock('@/store/resume/current', () => ({ default: { getState: () => api } }))
vi.mock('@/flows/share/store', () => ({ default: { getState: () => api } }))

vi.mock('@/flows/optimization/variants', () => ({
  default: { getState: () => api },
}))

vi.mock('@/composition/library/backup', () => ({
  downloadBackup: api.download,
}))

vi.mock('@/flows/tracker/job-context', () => ({
  bindJobResume: api.bind,
}))

vi.mock('@/store/tracker/job-context', () => ({
  useJobContextStore: { getState: () => api },
}))

vi.mock('@/routes/resume/editor/entry', () => ({ prepareEditor: api.prepare }))
vi.mock('../card-actions/menu', () => ({ libraryMenu: { load: api.menu } }))

vi.mock('@/flows/template/preview/components/resume-focus-preview', () => ({
  default: () => null,
}))

vi.mock('../../template-badge', () => ({ default: () => null }))

vi.mock('../dialogs', () => ({
  default: ({ action }: { action: string }) => (
    <span role='dialog'>{action}</span>
  ),
}))

vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn() } }))

const card: ResumeItem = {
  resume_id: 'r',
  type: 'default',
  display_name: '前端简历',
  created_at: '2026-12-01',
  isOffline: false,
}

const props = {
  onSelect: api.select,
  selectionDisabled: false,
  selecting: false,
}

function Current() {
  const location = useLocation()

  return (
    <output data-testid='path'>{location.pathname + location.search}</output>
  )
}

function renderCard(resume = card, path = '/resume') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ResumeCard resume={resume} {...props} />
      <Current />
    </MemoryRouter>,
  )
}

const button = (name: string) => screen.getByRole('button', { name })
const edit = () => fireEvent.click(button('编辑前端简历'))

beforeEach(() => {
  vi.resetAllMocks()
  api.context = { id: 'j', userId: 'u', resumeId: 'old' }
  api.libraryParents = {}
  api.libraryParentErrors = {}
  api.menu.mockImplementation(() => import('../card-actions/card-menu'))
})

test('云端岗位入口先关联，再带着岗位进入编辑器，分享和预览独立触发', async () => {
  api.bind.mockResolvedValue({ id: 'j', name: '开发' })
  renderCard(card, '/resume?jobId=j')
  fireEvent.click(button('分享'))
  expect(api.openDialog).toHaveBeenCalledWith('r', '前端简历')
  edit()

  await waitFor(() =>
    expect(api.setCurrentResume).toHaveBeenCalledWith('r', 'default'),
  )

  expect(api.bind).toHaveBeenCalledWith('j', 'r', expect.any(Function), 'old')
  expect(api.setContext).toHaveBeenCalledWith({ id: 'j', name: '开发' })

  expect(api.prepare).toHaveBeenCalledWith(
    expect.objectContaining({
      resumeId: 'r',
      accountId: 'u',
      updatedAt: card.created_at,
    }),
  )

  expect(screen.getByTestId('path')).toHaveTextContent('/resume/editor?jobId=j')
  fireEvent.click(button('放大预览前端简历'))
  expect(await screen.findByRole('dialog')).toHaveTextContent('放大预览')
})

test('岗位归属与当前账户不同时不允许发起绑定', async () => {
  api.context = { ...api.context, userId: 'other' }
  renderCard(card, '/resume?jobId=j')
  edit()

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith('请等岗位加载完成后再试。'),
  )

  expect(api.bind).not.toHaveBeenCalled()
  expect(api.setCurrentResume).not.toHaveBeenCalled()
})

test('岗位关联失败或岗位已切换时不导航', async () => {
  api.bind
    .mockRejectedValueOnce(Error('岗位已移除'))
    .mockImplementationOnce(() => {
      api.context = { ...api.context, id: 'other' }
    })

  renderCard(card, '/resume?jobId=j')
  edit()
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('岗位已移除'))
  edit()
  await waitFor(() => expect(api.bind).toHaveBeenCalledTimes(2))
  expect(api.setContext).not.toHaveBeenCalled()
  expect(api.setCurrentResume).not.toHaveBeenCalled()
})

test('本地版本提示先同步，备份中禁用重复点击，失败后恢复', async () => {
  let reject!: () => void

  api.download.mockReturnValue(
    new Promise((_, fail) => {
      reject = fail
    }),
  )

  renderCard({ ...card, isOffline: true }, '/resume?jobId=j')
  edit()
  expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('同步到云端'))
  expect(api.bind).not.toHaveBeenCalled()
  fireEvent.click(button('备份'))
  await waitFor(() => expect(api.download).toHaveBeenCalledWith('r'))
  expect(button('备份')).toBeDisabled()
  await act(async () => reject())
  expect(button('备份')).toBeEnabled()
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('备份失败'))
})

test('首次菜单慢加载可用 Escape 取消，失败重试后键盘选择创建岗位版本', async () => {
  let finish!: () => void

  const pending = new Promise<void>((done) => {
    finish = done
  })

  api.menu
    .mockImplementationOnce(async () => {
      await pending

      return import('../card-actions/card-menu')
    })
    .mockRejectedValueOnce(Error())

  renderCard()

  const trigger = button('简历更多操作')

  fireEvent.keyDown(trigger, { key: 'ArrowDown' })
  fireEvent.click(trigger)
  expect(api.menu).toHaveBeenCalledOnce()
  fireEvent.keyDown(trigger, { key: 'Escape' })

  await act(async () => {
    finish()
    await api.menu.mock.results[0].value
  })

  expect(screen.queryByRole('menu')).toBeNull()
  fireEvent.click(trigger)

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith('菜单加载失败，请重试'),
  )

  fireEvent.click(trigger)
  fireEvent.click(await screen.findByRole('menuitem', { name: '创建岗位版本' }))
  await waitFor(() => expect(api.openDeriveFor).toHaveBeenCalledWith('r'))
  expect(api.clearTask).toHaveBeenCalledWith('r')
})

test.each(['等待', '失败', '缺失', '正常'])(
  '定制版的来源状态为%s',
  async (state) => {
    if (state === '失败') api.libraryParentErrors.p = '未连接'
    if (state === '缺失') api.libraryParents.p = null
    if (state === '正常')
      api.libraryParents.p = { ...card, display_name: '通用版', resume_id: 'p' }

    renderCard({ ...card, parent_resume_id: 'p', derived_match_rate: 0.836 })
    expect(screen.getByText('匹配 84%')).toBeInTheDocument()

    if (state === '等待')
      expect(screen.getByText('正在读取原简历')).toBeInTheDocument()
    if (state === '失败') {
      fireEvent.click(button('重试读取原简历'))
      expect(api.loadLibraryParents).toHaveBeenCalledWith(['p'])
    }
    if (state === '缺失')
      expect(screen.getByText('找不到原简历')).toBeInTheDocument()
    if (state === '正常') {
      fireEvent.click(button('来自 通用版'))
      expect(api.setCurrentResume).toHaveBeenCalledWith('p', 'default')
      expect(screen.getByTestId('path')).toHaveTextContent('/resume/editor')
    }
  },
)

test('批量选择仅回传本行，不触发简历操作', () => {
  render(
    <MemoryRouter>
      <ResumeCard resume={card} {...props} selecting />
    </MemoryRouter>,
  )

  fireEvent.click(
    screen.getByRole('checkbox', { name: '选择前端简历（云端）' }),
  )

  expect(api.select).toHaveBeenCalledWith([card], true)
  expect(api.setCurrentResume).not.toHaveBeenCalled()
})
