// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useOverflowState } from '../hooks/use-overflow-state'
import { useHistoryDialogCloseReset } from '../hooks/use-history-dialog-motion'
import VersionPdfExportButton from '../components/version-pdf-export'
import PaperZoom from '../components/detail-panel/paper-zoom'
import DepartingPaper from '../components/detail-panel/departing-paper'

const { error, print, prepare, motion } = vi.hoisted(() => ({
  error: vi.fn(),
  print: vi.fn(async () => {}),
  prepare: vi.fn(),
  motion: { reduce: true },
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => motion.reduce,
}))

vi.mock('sonner', () => ({ toast: { error } }))

vi.mock('@/modules/template/ui/pagination/use-resume-print', () => ({
  useResumePrint: (opts: object) => {
    prepare(opts)

    return print
  },
}))

function paper() {
  const pages = document.createElement('div')

  Object.defineProperties(pages, {
    offsetWidth: { value: 720 },
    offsetHeight: { value: 1080 },
  })

  pages.textContent = '原版正文'

  return pages
}

beforeEach(() => {
  vi.clearAllMocks()
  motion.reduce = true
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('溢出容许一像素误差，监听容器与首个子节点，合并连续测量并在节点释放后停止监听', () => {
  vi.useFakeTimers()

  const observe = vi.fn()
  const stop = vi.fn()
  let resize!: () => void

  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe = observe
      disconnect = stop
    },
  )

  const container = document.createElement('div')

  container.appendChild(document.createElement('p'))

  let height = 101

  Object.defineProperties(container, {
    scrollHeight: { get: () => height },
    clientHeight: { value: 100 },
  })

  const { result } = renderHook(() => useOverflowState())

  act(() => result.current.ref(container))
  expect(observe).toHaveBeenCalledWith(container)
  expect(observe).toHaveBeenCalledWith(container.firstElementChild)
  act(() => vi.advanceTimersToNextFrame())
  expect(result.current.overflowing).toBe(false)
  height = 102

  act(() => {
    resize()
    fireEvent(window, new Event('resize'))
    vi.advanceTimersToNextFrame()
  })

  expect(result.current.overflowing).toBe(true)
  act(() => result.current.ref(null))
  expect(result.current.overflowing).toBe(false)
  expect(stop).toHaveBeenCalledOnce()
})

test('导出等待当前版本就绪，等待中出现快照错误则解除忙碌；重新请求成功后只打印一次', async () => {
  const documentRef = { current: paper() }

  const props = {
    documentRef,
    documentTitle: '开发',
    snapshotError: null,
    documentState: null,
  }

  const ready = {
    status: 'ready' as const,
    signature: null,
    fontFamily: 'sans-serif',
    fontWeights: [400],
    error: null,
  }

  const { rerender } = render(<VersionPdfExportButton {...props} />)

  const click = () =>
    fireEvent.click(screen.getByRole('button', { name: '导出 PDF' }))

  click()
  expect(screen.getByRole('button', { name: '准备中…' })).toBeDisabled()
  rerender(<VersionPdfExportButton {...props} snapshotError='版本读取失败' />)
  expect(error).toHaveBeenCalledWith('版本读取失败')
  click()
  expect(error).toHaveBeenCalledTimes(2)
  rerender(<VersionPdfExportButton {...props} documentState={ready} />)
  expect(print).not.toHaveBeenCalled()
  click()
  await waitFor(() => expect(print).toHaveBeenCalledOnce())

  expect(prepare).toHaveBeenCalledWith({
    contentRef: documentRef,
    documentState: ready,
    documentTitle: '开发-简历',
  })

  expect(screen.getByRole('button', { name: '导出 PDF' })).toBeEnabled()
})

test('历史版本放大预览复制静态纸页，关闭后回焦且不移动原件', async () => {
  const node = paper()

  render(<PaperZoom documentRef={{ current: node }} title='实习' />)

  const trigger = screen.getByRole('button', { name: '放大预览' })

  fireEvent.click(trigger)
  expect(screen.getByText('原版正文')).not.toBe(node)
  expect(node.isConnected).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: '原尺寸' }))
  fireEvent.click(screen.getByRole('button', { name: '适应宽度' }))
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

  for (const element of document.querySelectorAll('[data-state="closed"]')) {
    fireEvent(
      element,
      Object.assign(new Event('animationend', { bubbles: true }), {
        animationName: 'history-dialog-presence',
      }),
    )
  }

  await waitFor(() => expect(trigger).toHaveFocus())
})

test('退出中的旧纸页正确计算高度偏移，非目标动画不会移除，结束后清理偏移', () => {
  motion.reduce = false

  const ref = {
    current: {
      pages: paper(),
      width: 720,
      height: 1080,
      top: 120,
      transform: 'none',
      opacity: '1',
    },
  }

  const { container } = render(
    <div className='history-stage'>
      <div>
        <DepartingPaper departingRef={ref} />
      </div>
    </div>,
  )

  const stage = container.firstElementChild as HTMLElement

  expect(stage.style.getPropertyValue('--history-offset')).toBe('120px')

  const host = container.querySelector('.history-departing')!

  for (const name of ['child', 'history-tuck']) {
    const event = Object.assign(new Event('animationend', { bubbles: true }), {
      animationName: name,
    })

    fireEvent(host, event)

    fireEvent(
      host,
      Object.assign(new Event('webkitAnimationEnd', { bubbles: true }), {
        animationName: name,
      }),
    )

    expect(Boolean(screen.queryByText('原版正文'))).toBe(name === 'child')
  }

  expect(stage.style.getPropertyValue('--history-offset')).toBe('')
})

test('抽屉只在自身 transform 退出完成后重置，退出途中重开撤销下一帧的重置', () => {
  vi.useFakeTimers()
  motion.reduce = false

  const popup = paper()

  popup.dataset.slot = 'drawer-popup'

  const ref = { current: popup }
  const reset = vi.fn()

  const { rerender } = renderHook(
    (open: boolean) => useHistoryDialogCloseReset(open, reset, ref),
    { initialProps: false },
  )

  const finish = () =>
    fireEvent(
      popup,
      Object.assign(new Event('transitionend'), { propertyName: 'transform' }),
    )

  finish()
  rerender(true)
  act(() => vi.advanceTimersToNextFrame())
  expect(reset).not.toHaveBeenCalled()
  rerender(false)
  finish()
  act(() => vi.advanceTimersToNextFrame())
  expect(reset).toHaveBeenCalledOnce()
})
