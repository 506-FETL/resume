// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import type { ResumeItem } from '@/modules/resume/library/store/items/item'
import { useJobPreparation } from '../../../hooks/use-job-preparation'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import ResumeCard, { type EditAction } from '..'

const api = vi.hoisted(() => ({
  currentUser: { id: 'u' },
  setCurrentResume: vi.fn(),
  syncingIds: new Set<string>(),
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

vi.mock('@/modules/resume/library/store/library/parents', () => ({
  useLibraryParent: (id: string) => ({
    data: api.libraryParents[id],
    error: api.libraryParentErrors[id]
      ? new Error(api.libraryParentErrors[id])
      : null,
    refetch: () => api.loadLibraryParents([id]),
  }),
}))

vi.mock('@/modules/resume/library/store', () => ({
  default: Object.assign((select: (s: typeof api) => unknown) => select(api), {
    getState: () => api,
  }),
}))

vi.mock('@/modules/tracker/store/account-scope', () => {
  const scope = { userId: 'u', generation: 1 }

  return {
    getTrackerAccountScope: () => scope,
    isTrackerAccountScopeCurrent: (current: unknown) => current === scope,
    subscribeTrackerAccountScope: () => () => {},
  }
})

vi.mock('@/modules/identity/store', () => ({
  default: (select: (s: typeof api) => unknown) => select(api),
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: { getState: () => api },
}))

vi.mock('@/modules/share/store/quick-dialog', () => ({
  default: { getState: () => api },
}))

vi.mock('@/modules/optimization/store', () => ({
  default: { getState: () => api },
}))

vi.mock('@/modules/resume/library/adapters/local-documents', () => ({
  downloadBackup: api.download,
}))

vi.mock('@/modules/tracker/flows/job-context', () => ({
  bindJobResume: api.bind,
}))

vi.mock('@/modules/tracker/store/job-context', () => ({
  useJobContextStore: Object.assign(
    (select: (s: typeof api) => unknown) => select(api),
    { getState: () => api },
  ),
}))

vi.mock('@/routes/resume/editor/entry', () => ({ prepareEditor: api.prepare }))
vi.mock('../card-actions/menu', () => ({ libraryMenu: { load: api.menu } }))

vi.mock(
  '@/modules/template/flows/preview/components/resume-focus-preview',
  () => ({
    default: () => null,
  }),
)

vi.mock('../../template-badge', () => ({ default: () => null }))

vi.mock('../dialogs', () => ({
  default: ({ action, edit }: { action: string; edit: EditAction }) => (
    <div role='dialog'>
      {action}
      <button onClick={edit.run}>{edit.label}</button>
    </div>
  ),
}))

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))

const card: ResumeItem = {
  resume_id: 'r',
  type: 'default',
  display_name: '前端简历',
  created_at: '2026-12-01',
  isOffline: false,
}

const props = {
  onSelect: api.select,
  onInfo: vi.fn(),
  selectionDisabled: false,
  selecting: false,
}

function Current() {
  const location = useLocation()

  return (
    <output data-testid='path'>{location.pathname + location.search}</output>
  )
}

function Cards({
  items,
  selecting = false,
}: {
  items: ResumeItem[]
  selecting?: boolean
}) {
  const job = useJobPreparation(false)

  return items.map((resume) => (
    <ResumeCard
      key={resume.resume_id}
      resume={resume}
      {...props}
      selecting={selecting}
      job={job}
    />
  ))
}

function renderCard(resume = card, path = '/resume') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Cards items={[resume]} />
      <Current />
    </MemoryRouter>,
  )
}

const button = (name: string) => screen.getByRole('button', { name })
const edit = () => fireEvent.click(button('编辑前端简历'))

const waitForJobEditor = () =>
  waitFor(() =>
    expect(screen.getByTestId('path')).toHaveTextContent(
      /^\/resume\/editor\?jobId=j$/,
    ),
  )

beforeEach(() => {
  vi.resetAllMocks()
  api.context = { id: 'j', userId: 'u', resumeId: 'old' }

  api.setContext.mockImplementation((context) => {
    api.context = context
  })

  api.libraryParents = {}
  api.libraryParentErrors = {}
  api.menu.mockImplementation(() => import('../card-actions/card-menu'))
})

test('云端岗位入口先关联，再带着岗位进入编辑器，分享和预览独立触发', async () => {
  const saved = { ...api.context, resumeId: 'r', name: '开发' }

  api.bind.mockResolvedValue(saved)
  renderCard(card, '/resume?jobId=j')
  fireEvent.click(button('分享'))
  expect(api.openDialog).toHaveBeenCalledWith('r', '前端简历')
  edit()

  await waitForJobEditor()

  expect(api.setCurrentResume).toHaveBeenCalledWith('r', 'default')

  expect(api.bind).toHaveBeenCalledWith('j', 'r', expect.any(Function), 'old')
  expect(api.setContext).toHaveBeenCalledWith(saved)

  expect(api.prepare).toHaveBeenCalledWith(
    expect.objectContaining({
      resumeId: 'r',
      accountId: 'u',
      updatedAt: card.created_at,
    }),
  )

  fireEvent.click(button('放大预览前端简历'))
  expect(await screen.findByRole('dialog')).toHaveTextContent('放大预览')
})

test('普通编辑不发起岗位请求，生成中的云端稿只拦截编辑', async () => {
  const ordinary = renderCard()

  edit()
  expect(screen.getByTestId('path')).toHaveTextContent(/^\/resume\/editor$/)
  expect(api.bind).not.toHaveBeenCalled()
  ordinary.unmount()
  api.setCurrentResume.mockClear()
  api.bind.mockResolvedValue({ ...api.context, resumeId: 'r' })
  renderCard({ ...card, derived_status: 'generating' }, '/resume?jobId=j')
  edit()
  expect(toast.info).toHaveBeenCalledWith('岗位副本正在生成，请完成后再打开')
  expect(api.bind).not.toHaveBeenCalled()
  fireEvent.click(button('设为准备简历'))

  await waitFor(() => expect(toast.success).toHaveBeenCalledOnce())

  expect(api.bind).toHaveBeenCalledExactlyOnceWith(
    'j',
    'r',
    expect.any(Function),
    'old',
  )

  expect(api.setCurrentResume).not.toHaveBeenCalled()
  expect(screen.getByTestId('path')).toHaveTextContent(/^\/resume\?jobId=j$/)
})

test.each(['标题', '菜单', '预览'])(
  '%s编辑只绑定一次，确认后带岗位进入编辑器',
  async (entry) => {
    api.bind.mockResolvedValue({ ...api.context, resumeId: 'r' })
    renderCard(card, '/resume?jobId=j')

    if (entry === '菜单') {
      fireEvent.click(button('简历更多操作'))
      fireEvent.click(await screen.findByRole('menuitem', { name: '继续编辑' }))
    } else if (entry === '预览') {
      fireEvent.click(button('放大预览前端简历'))
      fireEvent.click(await screen.findByRole('button', { name: '继续编辑' }))
    } else {
      fireEvent.click(button('前端简历'))
    }

    await waitForJobEditor()

    expect(api.prepare).toHaveBeenCalledOnce()

    expect(api.bind).toHaveBeenCalledExactlyOnceWith(
      'j',
      'r',
      expect.any(Function),
      'old',
    )

    expect(toast.success).not.toHaveBeenCalled()
  },
)

test.each(['设置后编辑', '编辑后设置'])(
  '甲乙两卡交替%s，只有乙触发成功动作',
  async (order) => {
    const first = deferred<typeof api.context>()

    api.bind.mockReturnValueOnce(first.promise).mockResolvedValueOnce({
      ...api.context,
      resumeId: 'second',
    })

    render(
      <MemoryRouter initialEntries={['/resume?jobId=j']}>
        <Cards
          items={[
            card,
            { ...card, resume_id: 'second', display_name: '后端简历' },
          ]}
        />
        <Current />
      </MemoryRouter>,
    )

    const [setFirst, setLast] = screen.getAllByRole('button', {
      name: '设为准备简历',
    })

    const editing = order === '设置后编辑'

    fireEvent.click(editing ? setFirst : button('编辑前端简历'))
    await waitFor(() => expect(api.bind).toHaveBeenCalledOnce())
    fireEvent.click(editing ? button('编辑后端简历') : setLast)
    expect(api.bind).toHaveBeenCalledOnce()

    await act(async () => first.resolve({ ...api.context, resumeId: 'r' }))

    if (editing) {
      await waitForJobEditor()
    } else {
      await waitFor(() => expect(button('已用于此岗位')).toBeDisabled())
    }

    expect(api.setContext).toHaveBeenCalledTimes(2)

    expect(api.bind).toHaveBeenLastCalledWith(
      'j',
      'second',
      expect.any(Function),
      'r',
    )

    expect(api.setContext).toHaveBeenLastCalledWith(
      expect.objectContaining({ resumeId: 'second' }),
    )

    if (!editing) {
      expect(toast.success).toHaveBeenCalledOnce()
      expect(api.prepare).not.toHaveBeenCalled()
      expect(api.setCurrentResume).not.toHaveBeenCalled()

      expect(screen.getByTestId('path')).toHaveTextContent(
        /^\/resume\?jobId=j$/,
      )

      return
    }

    expect(api.setCurrentResume).toHaveBeenCalledExactlyOnceWith(
      'second',
      'default',
    )

    expect(api.prepare).toHaveBeenCalledOnce()
    expect(toast.success).not.toHaveBeenCalled()
  },
)

test.each([
  ['岗位未就绪', { id: 'another' }],
  ['岗位归属与当前账户不同', { userId: 'other' }],
] as const)('%s时不允许发起绑定', async (_, mismatch) => {
  api.context = { ...api.context, ...mismatch }
  renderCard(card, '/resume?jobId=j')

  expect(
    screen.queryByRole('button', { name: '设为准备简历' }),
  ).not.toBeInTheDocument()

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
    expect(toast.error).toHaveBeenCalledWith('菜单加载失败，请刷新页面'),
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
      <Cards items={[card]} selecting />
    </MemoryRouter>,
  )

  fireEvent.click(
    screen.getByRole('checkbox', { name: '选择前端简历（云端）' }),
  )

  expect(api.select).toHaveBeenCalledWith([card], true)
  expect(api.setCurrentResume).not.toHaveBeenCalled()
})

test.each(['分享', '创建岗位版本', '下载备份'])(
  '菜单退出期间离页，取消待打开的%s',
  async (label) => {
    const { unmount } = renderCard(
      { ...card, isOffline: label === '下载备份' },
      '/resume?jobId=j',
    )

    fireEvent.click(button('简历更多操作'))

    const item = await screen.findByRole('menuitem', { name: label })

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    try {
      fireEvent.click(item)
      unmount()

      await act(async () => {
        await vi.runOnlyPendingTimersAsync()
      })

      expect(api.openDialog).not.toHaveBeenCalled()
      expect(api.openDeriveFor).not.toHaveBeenCalled()
      expect(api.download).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  },
)

test('菜单退出期间同一份稿的来源已变，不能再按旧来源下载', async () => {
  const app = (resume: ResumeItem) => (
    <MemoryRouter initialEntries={['/resume']}>
      <Cards items={[resume]} />
    </MemoryRouter>
  )

  const { rerender } = render(app({ ...card, isOffline: true }))

  fireEvent.click(button('简历更多操作'))

  const item = await screen.findByRole('menuitem', { name: '下载备份' })

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

  try {
    fireEvent.click(item)
    rerender(app(card))

    await act(async () => {
      await vi.runOnlyPendingTimersAsync()
    })

    expect(api.download).not.toHaveBeenCalled()
    expect(api.openDialog).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

test.each(['failed', 'generating'] as const)(
  '状态为 %s 的稿件不能作为新岗位版本的原稿',
  async (derived_status) => {
    renderCard({ ...card, derived_status })
    fireEvent.click(button('简历更多操作'))

    const action = await screen.findByRole('menuitem', { name: '创建岗位版本' })

    expect(action).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(action)
    expect(api.openDeriveFor).not.toHaveBeenCalled()
  },
)

test('旧卡片在同步期间不能把当前稿改回正在清理的本地编号', () => {
  renderCard({ ...card, isOffline: true, resume_id: 'local-a' })
  api.syncingIds.add('local-a')

  try {
    edit()
    expect(api.setCurrentResume).not.toHaveBeenCalled()
    expect(api.prepare).not.toHaveBeenCalled()
    expect(screen.getByTestId('path')).toHaveTextContent(/^\/resume$/)
  } finally {
    api.syncingIds.clear()
  }

  edit()
  expect(api.setCurrentResume).toHaveBeenCalledWith('local-a', 'default')
})

test('同步中的本机原稿不允许从岗位版本跳转', () => {
  const id = 'local-a'

  api.libraryParents[id] = {
    ...card,
    resume_id: id,
    display_name: '本地原稿',
    isOffline: true,
  }

  api.syncingIds.add(id)

  try {
    renderCard({ ...card, parent_resume_id: id })
    expect(button('来自 本地原稿')).toBeDisabled()
  } finally {
    api.syncingIds.clear()
  }
})
