// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import EditPanel from '..'

vi.mock('../../collaboration/collaboration-controls', () => ({
  CollaborationControls: () => null,
}))

vi.mock('../../sidebar', () => ({ default: () => null }))
vi.mock('../../check-workspace', () => ({ default: () => null }))

vi.mock('../../check-workspace/mode-toggle', () => ({
  CheckModeToggle: () => null,
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

const key = 'gresume:editor:edit-panel-ratio'

const mount = () =>
  render(
    <EditPanel
      open
      activeTabId='basics'
      order={['basics']}
      visibilityState={{ basics: true }}
      onActivate={vi.fn()}
      onClose={vi.fn()}
    />,
  )

const handle = () =>
  screen.getByRole('separator', { name: '拖拽调整编辑栏宽度' })

const width = () => handle().parentElement?.style.width

beforeEach(() => {
  vi.stubGlobal('innerWidth', 1200)
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.removeItem(key)
})

test('键盘调整以比例记忆，窗口变宽或变窄后受像素上限与下限约束', () => {
  localStorage.setItem(key, '0.4')
  mount()
  expect(width()).toBe('480px')
  fireEvent.keyDown(handle(), { key: 'ArrowLeft' })
  expect(width()).toBe('510px')
  expect(Number(localStorage.getItem(key))).toBeCloseTo(0.425)
  fireEvent.keyDown(handle(), { key: 'ArrowRight' })
  expect(width()).toBe('480px')
  vi.stubGlobal('innerWidth', 2400)
  fireEvent(window, new Event('resize'))
  expect(width()).toBe('820px')
  vi.stubGlobal('innerWidth', 700)
  fireEvent(window, new Event('resize'))
  expect(width()).toBe('320px')
})

test('超界配置回退，捕获指针期间限制比例，拖拽结束保存并恢复文本选择', () => {
  localStorage.setItem(key, '9')

  const { unmount } = mount()
  const divider = handle()

  expect(divider).toHaveAttribute('aria-valuenow', '36')
  divider.setPointerCapture = vi.fn()
  divider.releasePointerCapture = vi.fn()
  fireEvent.pointerMove(divider, { clientX: 0 })
  expect(width()).toBe('432px')
  fireEvent.pointerDown(divider, { pointerId: 6 })
  expect(divider.setPointerCapture).toHaveBeenCalledWith(6)
  expect(document.body.style.userSelect).toBe('none')
  fireEvent.pointerMove(divider, { clientX: 0 })
  expect(width()).toBe('720px')
  fireEvent.pointerMove(divider, { clientX: 1190 })
  expect(divider).toHaveAttribute('aria-valuenow', '25')
  fireEvent.pointerUp(divider, { pointerId: 6 })
  expect(divider.releasePointerCapture).toHaveBeenCalledWith(6)
  fireEvent.lostPointerCapture(divider)
  expect(localStorage.getItem(key)).toBe('0.25')
  expect(document.body.style.userSelect).toBe('')
  fireEvent.pointerDown(divider)
  unmount()
  expect(document.body.style.userSelect).toBe('')
})

test('浏览器禁用本地存储时仍可操作键盘', () => {
  vi.stubGlobal('localStorage', undefined)
  mount()
  fireEvent.keyDown(handle(), { key: 'Enter' })
  expect(width()).toBe('432px')
  fireEvent.keyDown(handle(), { key: 'ArrowRight' })
  expect(width()).toBe('402px')
})
