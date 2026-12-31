// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { definition } from '../../../../../tests/support/playwright/template'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import type { useCommentRealtime } from '@/modules/review/flows/threads/hooks/use-comment-realtime'
import { ResumeCommentRealtimeSubscription } from '@/modules/review/adapters/api/realtime'
import {
  failure,
  network,
  raw,
  response,
  selection,
} from '@/modules/review/flows/threads/__SPEC__/fixtures'
import ResumeSharePage from '../index'
// 这里只验证权限与草稿，提前编译懒加载的评论面板，避免把编译时间计入交互等待。
import '../components/share-resume-comments'

const { fetchShare, realtime, print, measured } = vi.hoisted(() => ({
  fetchShare: vi.fn(),
  realtime: vi.fn<typeof useCommentRealtime>(),
  print: vi.fn(async () => {}),
  measured: vi.fn(),
}))

vi.mock('@/modules/share/adapters/view-service', () => ({
  fetchSharedResume: fetchShare,
}))

vi.mock('@/routes/share/view', () => ({ takeShareOpening: vi.fn() }))

vi.mock('@/modules/review/flows/threads/hooks/use-comment-realtime', () => ({
  useCommentRealtime: realtime,
}))

vi.mock('@/lib/transport/supabase/client', async () => ({
  default: {
    ...(await import('@/modules/review/flows/threads/__SPEC__/client')),
    auth: {
      onAuthStateChange: vi.fn(),
      getSession: async () => ({ data: { session: null } }),
    },
  },
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('@/modules/template/ui/pagination/use-resume-print', () => ({
  useResumePrint: () => print,
}))

vi.mock(
  '@/modules/template/flows/components/resume/scaled-readonly-preview',
  () => ({
    default: (props: {
      appearance: { basics: { name: string } }
      onDocumentStateChange: () => void
    }) => {
      measured(props.onDocumentStateChange)

      return <p>{props.appearance.basics.name}</p>
    },
  }),
)

const view = {
  snapshot: buildResumeSnapshot({
    templateBinding: {
      templateId: 'default',
      templateVersion: 3,
      source: 'official',
    },
    basics: { name: '候选人' },
  }),
  templateDefinition: definition,
  displayName: '公开简历',
  contentRevision: 'one',
  sourceKind: 'current',
  documentRevision: 1,
}

const access = {
  shareId: 'link',
  versionId: 3,
  releaseId: 'release',
  allowComments: true,
  commentScopeId: 'scope',
  commentAccessToken: 'test-session',
  commentAccessExpiresAt: '2030-01-01',
}

function renderReader() {
  return render(
    <MemoryRouter initialEntries={['/share/view/local']}>
      <Routes>
        <Route path='/share/view/:token' element={<ResumeSharePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

async function click(name: string, role = 'button') {
  fireEvent.click(await screen.findByRole(role, { name }, { timeout: 2500 }))
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchShare.mockReset().mockResolvedValue(view)
  realtime.mockReturnValue({ refreshThreads: vi.fn(), loadError: undefined })
  Object.assign(Element.prototype, { getAnimations: () => [] })
})

afterEach(() => {
  cleanup()
  user.getState().setCurrentUser(null)
  realtime.mockReset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
})

test('区分网络失败、空白密码、错误密码和限流，只读展示链接不在切回时重发密码', async () => {
  fetchShare
    .mockRejectedValueOnce(new Error('离线'))
    .mockResolvedValueOnce({ needPassword: true })
    .mockRejectedValueOnce(new Error('网络失败'))
    .mockResolvedValueOnce({ needPassword: true, wrongPassword: true })
    .mockResolvedValueOnce({
      needPassword: true,
      wrongPassword: true,
      rateLimited: true,
    })
    .mockResolvedValueOnce({ ...view, readAccessToken: 'reader-only' })

  renderReader()
  await click('重新加载')

  const input = await screen.findByLabelText('访问密码')

  fireEvent.change(input, { target: { value: '  ' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.getByRole('button', { name: '查看简历' })).toBeDisabled()
  expect(fetchShare).toHaveBeenCalledTimes(2)
  fireEvent.change(input, { target: { value: ' 本地测试 ' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  await screen.findByText('暂时无法验证密码，请重试。')
  await click('查看简历')
  await screen.findByText('密码错误，请重试。')
  await click('查看简历')
  await screen.findByText('尝试过于频繁，请稍后再试。')
  await click('查看简历')
  await screen.findByText('候选人')
  fireEvent(window, new Event('focus'))
  fireEvent(window, new Event('online'))
  expect(fetchShare).toHaveBeenCalledTimes(6)
  expect(screen.queryByRole('button', { name: '展开评论' })).toBeNull()
  fetchShare.mockResolvedValueOnce({ needPassword: true })
  fireEvent(document, new Event('visibilitychange'))
  await screen.findByLabelText('访问密码')

  expect(fetchShare).toHaveBeenLastCalledWith(
    'local',
    undefined,
    expect.objectContaining({
      refresh: true,
      accessToken: 'reader-only',
      knownContentRevision: 'one',
    }),
  )

  expect(screen.queryByText('候选人')).toBeNull()
})

test('历史版本切回时复查权限，连续切换不重复请求', async () => {
  fetchShare.mockResolvedValueOnce({ ...view, sourceKind: 'history' })
  renderReader()
  await screen.findByText('候选人')
  fireEvent(window, new Event('focus'))
  fetchShare.mockResolvedValueOnce({ unavailable: true })
  fireEvent(document, new Event('visibilitychange'))
  fireEvent(document, new Event('visibilitychange'))
  await screen.findByText('链接不可用')
  expect(fetchShare).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('候选人')).toBeNull()
})

test('等当前文档排版就绪才可导出，缩放可切回适宽，访问失效后撤下简历和工具栏', async () => {
  renderReader()
  await screen.findByText('随编辑更新')
  expect(screen.getByRole('button', { name: '准备中…' })).toBeDisabled()
  act(() => measured.mock.lastCall![0]({ status: 'ready', signature: 'one' }))
  await click('下载 PDF')
  expect(print).toHaveBeenCalledOnce()

  fireEvent.keyDown(screen.getByRole('combobox', { name: '文档显示比例' }), {
    key: 'ArrowDown',
  })

  await click('75%', 'option')

  expect(screen.getByRole('button', { name: '适宽' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )

  await click('适宽')

  expect(screen.getByRole('button', { name: '适宽' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  fetchShare.mockResolvedValueOnce({ unavailable: true })
  fireEvent(window, new Event('focus'))
  fireEvent(window, new Event('online'))
  expect(fetchShare).toHaveBeenCalledOnce()
  fireEvent(document, new Event('visibilitychange'))
  await screen.findByText('链接不可用')
  expect(screen.queryByText('候选人')).toBeNull()
})

test('连续阅读超过十五分钟，首次回复按需刷新凭证并保留草稿', async () => {
  const { fetch, body } = network()
  const now = Date.now()

  fetchShare
    .mockResolvedValueOnce({
      ...view,
      ...access,
      commentAccessExpiresAt: new Date(now + 900_000).toISOString(),
    })
    .mockResolvedValue({ ...view, ...access, commentAccessToken: 'renewed' })

  renderReader()
  await screen.findByRole('button', { name: '展开评论' })

  const { client, store } = realtime.mock.lastCall![0]

  act(() => store.getState().setDraft('thread', '在写的回复'))
  vi.spyOn(Date, 'now').mockReturnValue(now + 901_000)

  fetch.mockResolvedValueOnce(response({ thread: raw.threads[0] }))

  await act(async () => {
    await client.createReply(
      { id: 'thread' },
      '在写的回复',
      'parent',
      crypto.randomUUID(),
    )
  })

  expect(body()).toMatchObject({ op: 'create_reply', accessToken: 'renewed' })
  expect(fetch).toHaveBeenCalledOnce()
  expect(store.getState().draftsByThreadKey.thread).toBe('在写的回复')
})

test('令牌轮换保留分享评论草稿，换账号和退出清除草稿与已读状态', async () => {
  const login = (id: string | null) =>
    user.getState().setCurrentUser(id ? ({ id } as SupabaseUser) : null)

  login('a')
  fetchShare.mockResolvedValue({ ...view, ...access })
  renderReader()
  await screen.findByRole('button', { name: '展开评论' })

  const session = () => realtime.mock.lastCall![0]
  const state = () => session().store.getState()

  act(() => state().setDraft('thread', '私人草稿'))

  fetchShare.mockResolvedValueOnce({
    ...view,
    ...access,
    commentAccessToken: 'rotated',
  })

  await act(async () => {
    await session().refreshAccess!()
  })

  expect(state().draftsByThreadKey.thread).toBe('私人草稿')

  for (const account of ['b', null]) {
    act(() => {
      state().setDraft('thread', '未发送')
      state().markReadLocally(8)
    })

    expect(state().lastReadEventSeq).toBe(8)
    act(() => login(account))
    expect(state().draftsByThreadKey).toEqual({})
    expect(state().lastReadEventSeq).toBe(0)
  }
})

async function connectComments() {
  const hooks = await vi.importActual<
    typeof import('@/modules/review/flows/threads/hooks/use-comment-realtime')
  >('@/modules/review/flows/threads/hooks/use-comment-realtime')

  realtime.mockImplementation(hooks.useCommentRealtime)

  vi.spyOn(
    ResumeCommentRealtimeSubscription.prototype,
    'connect',
  ).mockImplementation(() => {})

  return network()
}

test('收紧联系方式权限后，即使评论刷新失败也不展示旧讨论', async () => {
  const { fetch } = await connectComments()

  fetch
    .mockResolvedValueOnce(response(raw))
    .mockResolvedValueOnce(failure('rate_limited', '评论暂不可用'))

  fetchShare
    .mockResolvedValueOnce({ ...view, ...access, commentPrivacy: 'true:true' })
    .mockResolvedValueOnce({
      ...view,
      ...access,
      commentPrivacy: 'false:true',
      contentRevision: 'masked',
    })

  renderReader()
  await click('展开评论')
  await screen.findByText('请补充背景')

  await act(async () => {
    await realtime.mock.lastCall![0].refreshAccess!()
  })

  await screen.findByText('评论暂不可用')
  expect(screen.queryByText('请补充背景')).toBeNull()
})

test('正文更新后撤下旧评论、刷新选区哈希并保留草稿，权限撤销后要求重新验证', async () => {
  const { fetch, body } = await connectComments()

  fetch
    .mockResolvedValueOnce(
      response({
        ...raw,
        scope: { ...raw.scope, document_revision: 1 },
      }),
    )
    .mockResolvedValueOnce(
      response({
        ...raw,
        scope: { ...raw.scope, document_hash: 'new-hash' },
        threads: [],
        threadReadStates: [],
      }),
    )

  fetchShare.mockResolvedValue({ ...view, ...access })
  renderReader()
  await screen.findByRole('button', { name: '展开评论' })

  const session = realtime.mock.lastCall![0]
  const state = session.store.getState

  await waitFor(() =>
    expect(
      state()
        .threads()
        .map((item) => item.id),
    ).toEqual(['thread']),
  )

  act(() => {
    state().setDraft('thread', '未发送评论')
    state().setSelection(selection)
  })

  await act(async () => {
    await session.refreshAccess!()
  })

  expect(fetch).toHaveBeenCalledOnce()

  fetchShare.mockResolvedValueOnce({
    ...view,
    ...access,
    commentAccessToken: 'second',
    documentRevision: 2,
    contentRevision: 'two',
  })

  await act(async () => {
    const updated = await session.refreshAccess!()

    expect(updated).toMatchObject({ accessToken: 'second' })
  })

  await waitFor(() => expect(state().scope?.documentHash).toBe('new-hash'))

  expect(body(1)).toMatchObject({
    op: 'bootstrap_scope',
    accessToken: 'second',
  })

  expect(
    state()
      .threads()
      .map((item) => item.id),
  ).toEqual([])

  expect(state().selection).toBeNull()
  expect(state().contentNotice).toContain('内容已更新')
  expect(state().draftsByThreadKey.thread).toBe('未发送评论')
  await click('展开评论')
  await screen.findByRole('dialog', { name: '简历评论' })
  fetchShare.mockResolvedValueOnce({ needPassword: true })

  await act(async () => {
    await expect(session.refreshAccess!()).rejects.toMatchObject({
      code: 'share_unavailable',
    })
  })

  await screen.findByLabelText('访问密码')
  expect(screen.queryByText('候选人')).toBeNull()
})

test('页面隐藏暂停校验，恢复可见时只发一次请求；离开中止在途校验', async () => {
  const app = renderReader()

  await screen.findByText('候选人')

  const visible = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)

  fireEvent(document, new Event('visibilitychange'))
  fireEvent(window, new Event('focus'))
  expect(fetchShare).toHaveBeenCalledOnce()
  visible.mockReturnValue(false)

  let finish!: (body: object) => void

  fetchShare.mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done
      }),
  )

  fireEvent(document, new Event('visibilitychange'))
  fireEvent(window, new Event('online'))
  expect(fetchShare).toHaveBeenCalledTimes(2)

  const signal = fetchShare.mock.lastCall![2].signal

  app.unmount()
  expect(signal.aborted).toBe(true)
  finish({ unavailable: true })
})

test('无分享标识时不读取资源；收到发布批次变更后重新验证权限', async () => {
  const missing = render(
    <MemoryRouter>
      <ResumeSharePage />
    </MemoryRouter>,
  )

  await screen.findByText('链接不可用')
  expect(fetchShare).not.toHaveBeenCalled()
  missing.unmount()

  fetchShare
    .mockResolvedValueOnce({ ...view, ...access })
    .mockResolvedValueOnce({ unavailable: true })

  renderReader()
  await screen.findByRole('button', { name: '展开评论' })
  act(() => realtime.mock.lastCall![0].onAccessInvalidated?.('stale_release'))
  await screen.findByText('链接不可用')

  expect(fetchShare).toHaveBeenLastCalledWith(
    'local',
    undefined,
    expect.objectContaining({ accessToken: 'test-session', refresh: true }),
  )
})
