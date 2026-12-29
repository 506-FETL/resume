// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const app = vi.hoisted(() => ({
  callback: false,
  auth: vi.fn(),
  start: vi.fn(),
  shell: vi.fn(),
  page: vi.fn(),
  render: vi.fn(),
  hydrate: vi.fn(),
  record: vi.fn(),
  prepare: vi.fn(),
  takeOver: vi.fn(),
}))

vi.mock('react-dom/client', () => ({
  createRoot: () => ({ render: app.render }),
  hydrateRoot: app.hydrate,
}))

vi.mock('@/lib/diagnostics', async (original) => ({
  ...(await original<typeof import('@/lib/diagnostics')>()),
  startDiagnostics: vi.fn(),
  measureRequest: vi.fn(),
  record: app.record,
}))

vi.mock('@/modules/identity/flows/components/auth-session/load', () => ({
  authSession: { load: app.auth },
}))

vi.mock(
  '@/modules/identity/flows/components/auth-session/subscription',
  () => ({
    startAuthSession: app.start,
  }),
)

vi.mock('@/app/layout/workspace/load-dashboard-shell', () => ({
  dashboardShell: { load: app.shell },
}))

vi.mock('@/routes/visit', () => ({
  selectWorkspaceVisit: vi.fn(),
  preloadPage: app.page,
}))

vi.mock('@/routes/workspace/first-resume', () => ({
  prepareFirstResume: app.prepare,
}))

vi.mock('@/app/first-open/finish-opening', () => ({
  FinishOpening: () => null,
}))

vi.mock('@/modules/identity/adapters/callback', () => ({
  get hasAuthCallback() {
    return app.callback
  },
}))

vi.mock('@/workspace-app', () => ({ default: () => null }))
vi.mock('@/home', () => ({ default: () => null }))

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  app.auth.mockResolvedValue(null)
  app.shell.mockResolvedValue(true)
  app.page.mockResolvedValue(true)

  app.prepare.mockReturnValue({
    visible: true,
    ready: Promise.resolve(),
    takeOver: app.takeOver,
  })

  app.callback = false
  document.body.innerHTML = '<main id="root">首屏正文</main>'
  history.replaceState(null, '', '/workspace')
})

afterEach(() => {
  document.body.replaceChildren()
  document.head.replaceChildren()
  history.replaceState(null, '', '/')
})

test('公共首页有预渲染正文时复用节点并跳过工作台认证', async () => {
  history.replaceState(null, '', '/')
  await import('@/main')
  await vi.waitFor(() => expect(app.hydrate).toHaveBeenCalledOnce())
  expect(app.render).not.toHaveBeenCalled()
  expect(app.auth).not.toHaveBeenCalled()
  expect(document.body.textContent).toBe('首屏正文')
})

test('旧邮件根路径移交到工作台，保留回调参数和锚点，移除公开首页元数据', async () => {
  document.head.innerHTML =
    '<link rel="canonical"><meta name="description"><meta property="og:title">'
  app.callback = true
  history.replaceState({ key: 'existing' }, '', '/?code=test#recovery')
  await import('@/main')
  await vi.waitFor(() => expect(app.render).toHaveBeenCalledOnce())

  expect(location.pathname + location.search + location.hash).toBe(
    '/workspace?code=test#recovery',
  )

  expect(history.state.key).toBe('existing')

  expect(
    document.head.querySelector('meta[name=robots]')?.getAttribute('content'),
  ).toBe('noindex')

  expect(
    document.head.querySelector('link,meta[name=description],meta[property]'),
  ).toBeNull()

  expect(document.body.textContent).toBe('')
  expect(app.auth).toHaveBeenCalledOnce()
})

test('打开首份简历时等待工作区资源，失败后结束占位并明确提示刷新', async () => {
  document.body.insertAdjacentHTML(
    'beforeend',
    '<template id="first-resume"></template>',
  )

  document.head.innerHTML =
    '<style id="opening-style">body{color:black}</style>'

  app.page.mockResolvedValue(false)
  await import('@/main')

  await vi.waitFor(() =>
    expect(app.record).toHaveBeenCalledWith('startup', 'failed'),
  )

  expect(app.takeOver).toHaveBeenCalledOnce()
  expect(document.querySelector('[role=alert]')?.textContent).toContain('刷新')
  expect(app.render).not.toHaveBeenCalled()
})

test('预置样式加载失败仍继续渲染真实工作台', async () => {
  document.head.innerHTML = '<link id="opening-style" rel="stylesheet">'

  const style = document.querySelector('link')!

  await import('@/main')
  expect(app.render).not.toHaveBeenCalled()
  style.dispatchEvent(new Event('error'))
  await vi.waitFor(() => expect(app.render).toHaveBeenCalledOnce())
  expect(style.id).toBe('')
  expect(app.start).toHaveBeenCalledOnce()
  expect(document.title).toBe('GResume')
})
