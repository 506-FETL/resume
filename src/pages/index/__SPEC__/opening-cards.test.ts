// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { showOpeningCards } from '../opening-cards'

const auth = vi.hoisted(() => ({
  currentUser: { id: 'a' },
  authStatus: 'authenticated',
}))

const setCurrentResume = vi.hoisted(() => vi.fn())

vi.mock('@/modules/identity/store', () => ({
  default: { getState: () => auth },
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: { getState: () => ({ setCurrentResume }) },
}))

const card = {
  resume_id: 'r1',
  display_name: '云端',
  type: 'default',
  created_at: '2026-12-01',
  updated_at: '2026-12-03',
  parent_resume_id: null,
  isOffline: false,
} as const

const article = document.createElement('article')

beforeEach(() => {
  vi.clearAllMocks()
  auth.currentUser.id = 'a'
  auth.authStatus = 'authenticated'

  const root = document.createElement('div')

  root.id = 'workspace-opening'
  root.append(article)
  document.body.append(root)
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

test('首帧按编辑时间混排最近两份，缺名称时也可以打开正确的本地简历', () => {
  showOpeningCards(
    'a',
    [card, { ...card, resume_id: 'older', updated_at: '2026-12-02' }],
    [
      {
        ...card,
        resume_id: 'local',
        display_name: '',
        isOffline: true,
        created_at: '2026-12-04',
        updated_at: '',
      },
    ],
  )

  expect(Array.from(article.children, (x) => x.textContent)).toEqual([
    '未命名简历',
    '云端',
  ])

  const first = article.querySelector('button')!

  expect(first.getAttribute('aria-label')).toBe('编辑《未命名简历》')

  const assign = vi.fn()

  vi.stubGlobal('window', { location: { assign } })
  first.click()
  expect(setCurrentResume).toHaveBeenCalledWith('local', 'default')
  expect(assign).toHaveBeenCalledWith('/resume/editor')
})

test('账户切换或首帧被接管后，失效的快捷入口不能打开旧简历', () => {
  showOpeningCards('a', [card], [])

  const first = article.querySelector('button')!

  auth.currentUser.id = 'b'
  first.click()
  showOpeningCards('a', [card], [])
  expect(article.children).toHaveLength(0)
  expect(article.getAttribute('aria-hidden')).toBe('true')
  auth.currentUser.id = 'a'
  first.click()
  expect(setCurrentResume).not.toHaveBeenCalled()
  auth.authStatus = 'unknown'
  showOpeningCards('a', [card], [])
  expect(article.textContent).toBe('')
  article.remove()
  showOpeningCards('a', [card], [])
  expect(article.isConnected).toBe(false)
})
