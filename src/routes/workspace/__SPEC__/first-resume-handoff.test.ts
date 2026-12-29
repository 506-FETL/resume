// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createStore } from 'zustand'
import { prepareFirstResume } from '../first-resume'

const account = createStore(() => ({ authStatus: 'anonymous' }))
const local = { hasLoaded: false, total: 0, error: null }

const dashboard = createStore(() => ({
  accountId: null,
  local,
  cloud: { ...local, hasLoaded: true },
}))

const library = createStore(() => ({
  libraryHasLoaded: true,
  libraryLoading: false,
  libraryItems: [],
  libraryError: null,
  libraryTotal: 0,
  libraryQuery: '',
  librarySearchInput: '',
  filterMode: 'all',
  libraryCountsLoading: false,
  libraryCountsError: null,
}))

const handoff = vi.fn()

vi.mock('@/modules/identity/store', () => ({ default: account }))
vi.mock('@/pages/index/store', () => ({ default: dashboard }))
vi.mock('@/modules/resume/library/store', () => ({ default: library }))

vi.mock('@/app/first-open/handoff', () => ({
  bindOpening: () => handoff,
}))

const container = document.createElement('main')

beforeEach(() => {
  vi.clearAllMocks()
  account.setState(account.getInitialState(), true)
  dashboard.setState(dashboard.getInitialState(), true)
  library.setState(library.getInitialState(), true)

  document.body.innerHTML =
    '<template id="first-resume"><h2>创建第一份简历</h2></template>'
  container.innerHTML = '<div id="workspace-opening"></div>'
  document.body.append(container)
})

afterEach(() => {
  document.body.replaceChildren()
  localStorage.clear()
  vi.unstubAllGlobals()
})

test('工作台等本地和云端都确认为空才能接管，登录后清空访客入口', async () => {
  const opening = prepareFirstResume(container, '/workspace')!

  expect(opening.visible).toBe(false)
  dashboard.setState({ local: { ...local, hasLoaded: true } })
  await opening.ready
  expect(opening.visible).toBe(true)
  expect(container.textContent).toContain('创建第一份简历')
  account.setState({ authStatus: 'authenticated' })
  expect(opening.visible).toBe(false)
  expect(container.textContent).toBe('')
  opening.takeOver()
  expect(handoff).toHaveBeenCalledOnce()
})

test('已有内容、筛选后为空或浏览器侧栏折叠时均不覆盖原首屏', async () => {
  dashboard.setState({ local: { ...local, hasLoaded: true, total: 2 } })

  const dashboardOpening = prepareFirstResume(container, '/workspace')!

  await dashboardOpening.ready
  expect(dashboardOpening.visible).toBe(false)
  library.setState({ librarySearchInput: '前端' })

  const page = prepareFirstResume(container, '/resume')!

  await page.ready
  expect(page.visible).toBe(false)
  localStorage.setItem('sidebarOpen', 'false')
  expect(prepareFirstResume(container, '/resume')).toBeUndefined()
  expect(container.querySelector('#workspace-opening')).toBeTruthy()
})

test('正式页面先接管时取消等待，迟到的数据不覆盖新页面', async () => {
  const opening = prepareFirstResume(container, '/workspace')!

  opening.takeOver()
  container.textContent = '已挂载'
  dashboard.setState({ local: { ...local, hasLoaded: true } })
  await opening.ready
  expect(container.textContent).toBe('已挂载')
  expect(document.querySelector('template')).toBeNull()
  expect(handoff).not.toHaveBeenCalled()
})

test('无占位时等待首屏内容绘制，接管后解除观察与账户订阅', async () => {
  container.replaceChildren()

  let paint!: (name: string) => void
  const disconnect = vi.fn()
  const observe = vi.fn()

  vi.stubGlobal(
    'PerformanceObserver',
    class {
      static supportedEntryTypes = ['paint']
      constructor(read: (entries: object) => void) {
        paint = (name) =>
          read({
            getEntriesByName: (type: string) => (name === type ? [{}] : []),
          })
      }
      observe = observe
      disconnect = disconnect
    },
  )

  const opening = prepareFirstResume(container, '/resume')!

  await vi.waitFor(() =>
    expect(observe).toHaveBeenCalledWith({ type: 'paint', buffered: true }),
  )

  paint('first-paint')
  expect(disconnect).not.toHaveBeenCalled()
  paint('first-contentful-paint')
  await opening.ready
  expect(disconnect).toHaveBeenCalled()
  opening.takeOver()
  expect(handoff).toHaveBeenCalledOnce()
  account.setState({ authStatus: 'authenticated' })
  expect(handoff).toHaveBeenCalledOnce()
})
