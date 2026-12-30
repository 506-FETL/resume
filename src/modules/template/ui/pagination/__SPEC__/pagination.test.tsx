// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { usePaginationPlan } from '../use-pagination-plan'
import {
  measurePaginationSnapshot,
  waitForResumeFont,
  waitForResumeImages,
} from '../utils'
import { useResumePrint } from '../use-resume-print'
import type { ResumeDocumentState } from '../types'

const { toast, print, options } = vi.hoisted(() => ({
  toast: { info: vi.fn(), error: vi.fn() },
  print: vi.fn(),
  options: vi.fn(),
}))

vi.mock('@/styles/fonts/lxgw-wenkai.css?url', () => ({
  default: '/assets/lxgw-wenkai.css',
}))

vi.mock('sonner', () => ({ toast }))

vi.mock('react-to-print', () => ({
  useReactToPrint: (value: unknown) => {
    options(value)

    return print
  },
}))

function layout() {
  const page = document.createElement('div')
  const viewport = document.createElement('div')
  const source = document.createElement('div')

  page.append(viewport)
  viewport.append(source)
  page.getBoundingClientRect = () => new DOMRect(0, 0, 210, 297)
  viewport.getBoundingClientRect = () => new DOMRect(10, 10, 190, 277)
  source.getBoundingClientRect = () => new DOMRect(10, 10, 190, 120)

  return {
    page,
    viewport,
    source,
    familyName: 'system-ui',
    weights: [400],
    fontFamily: 'system-ui',
  }
}

afterEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

it('资源就绪后发布签名，换版保留上一版预览，模板失败可在资源恢复后再次测量', async () => {
  vi.useFakeTimers()

  const elements = layout()

  const { result, rerender } = renderHook(
    (contentVersion: object) =>
      usePaginationPlan({ ...elements, contentVersion }),
    { initialProps: {} },
  )

  const advance = async () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(80)
    })

  await advance()
  expect(result.current.status).toBe('ready')

  const snapshot = result.current.snapshot

  expect(snapshot?.segments).toEqual([
    { start: 0, end: 120, startKey: 'start', endKey: 'end' },
  ])

  const gate = document.createElement('div')

  gate.dataset.resumeRuntimeReady = 'false'
  gate.dataset.resumeRuntimeError = '素材失效'
  elements.source.append(gate)
  rerender({})
  expect(result.current.snapshot).toBeNull()
  expect(result.current.displaySnapshot).toBe(snapshot)
  await advance()
  expect(result.current.error).toBe('素材失效')

  await act(async () => {
    gate.remove()
  })

  await advance()
  expect(result.current.status).toBe('ready')
  expect(result.current.error).toBeNull()
})

it.each(['换图重测', '切换文稿'])(
  '%s 后旧图片的解码结果不覆盖新分页',
  async (change) => {
    vi.useFakeTimers()

    const elements = layout()
    const image = document.createElement('img')
    const first = deferred<void>()

    image.decode = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(undefined)

    Object.defineProperties(image, {
      naturalWidth: { value: 50 },
      naturalHeight: { value: 50 },
    })

    elements.source.append(image)

    const { result, rerender } = renderHook(
      (contentVersion: object) =>
        usePaginationPlan({ ...elements, contentVersion }),
      { initialProps: {} },
    )

    const advance = () =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(80)
      })

    await advance()
    expect(image.decode).toHaveBeenCalledOnce()
    expect(result.current.status).toBe('measuring')

    if (change === '切换文稿') rerender({})
    else image.src = '/updated.png'

    await advance()
    expect(result.current.status).toBe('ready')

    const snapshot = result.current.snapshot

    if (change === '切换文稿')
      first.reject(new Error('上一份文稿的头像加载失败'))
    else first.resolve()

    await advance()
    expect(result.current.status).toBe('ready')
    expect(result.current.snapshot).toBe(snapshot)
    expect(result.current.error).toBeNull()
  },
)

it('坐标舍入变化不触发逐帧重测，破损区域不能生成分页计划', async () => {
  vi.useFakeTimers()

  const elements = layout()
  let height = 120

  elements.source.getBoundingClientRect = () => new DOMRect(0, 0, 180, height++)

  const contentVersion = {}

  const { result, unmount } = renderHook(() =>
    usePaginationPlan({ ...elements, contentVersion }),
  )

  await act(async () => {
    await vi.advanceTimersByTimeAsync(220)
  })

  expect(result.current.status).toBe('ready')
  unmount()

  const source = document.createElement('div')

  source.dataset.resumeRegionSource = 'main'
  elements.source.append(source)
  expect(() => measurePaginationSnapshot(elements)).toThrow(/缺少测量视口/)
  elements.source.dataset.resumeRegionViewport = 'main'
  elements.source.getBoundingClientRect = () => new DOMRect()
  expect(() => measurePaginationSnapshot(elements)).toThrow(/没有可用空间/)
})

it('按选中的字体共享样式请求，失败后重新加载再测量', async () => {
  const doc = document.implementation.createHTMLDocument()
  const load = vi.fn().mockResolvedValue([{}])

  Object.assign(doc, {
    fonts: { load, ready: Promise.resolve(), check: () => true },
  })

  const prepare = () => waitForResumeFont(doc, 'LXGW WenKai', [500])
  const requests = Promise.allSettled([prepare(), prepare()])
  const links = doc.head.getElementsByTagName('link')

  expect(links).toHaveLength(1)
  expect(links[0].href).toContain('lxgw-wenkai')
  expect(load).not.toHaveBeenCalled()
  links[0].dispatchEvent(new Event('error'))

  expect((await requests).map((r) => r.status)).toEqual([
    'rejected',
    'rejected',
  ])

  expect(links).toHaveLength(0)

  const retry = prepare()

  links[0].dispatchEvent(new Event('load'))
  await retry
  expect(load).toHaveBeenCalledOnce()
})

it('字重缺失、解码失败、解码超时都会阻止发布，定时器随请求结束释放', async () => {
  const doc = document.implementation.createHTMLDocument()
  const load = vi.fn().mockResolvedValue([])

  Object.assign(doc, {
    fonts: { load, ready: Promise.resolve(), check: () => false },
  })

  await expect(waitForResumeFont(doc, '示例', [400])).rejects.toThrow(/未注册/)
  load.mockResolvedValue([{}])
  await expect(waitForResumeFont(doc, '示例', [400])).resolves.toBeUndefined()
  vi.useFakeTimers()

  const image = document.createElement('img')

  doc.body.append(image)
  image.decode = vi.fn().mockResolvedValue(undefined)
  await expect(waitForResumeImages(doc)).rejects.toThrow(/加载失败/)
  image.decode = () => new Promise(() => {})

  const rejected = expect(waitForResumeImages(doc)).rejects.toThrow(/加载超时/)

  await vi.advanceTimersByTimeAsync(10000)
  await rejected
  expect(vi.getTimerCount()).toBe(0)
})

it('未就绪和分页错误均不调用打印，异常副本立即释放并透出原因', async () => {
  const state: ResumeDocumentState = {
    status: 'measuring',
    fontFamily: '测试',
    fontWeights: [400],
    error: null,
    signature: null,
  }

  const { result, rerender } = renderHook(
    (documentState: ResumeDocumentState) =>
      useResumePrint({
        documentState,
        contentRef: { current: null },
        documentTitle: '测试',
      }),
    { initialProps: state },
  )

  expect(await result.current()).toBe(false)
  expect(toast.info).toHaveBeenCalledWith('简历分页准备中')
  rerender({ ...state, status: 'error', error: '页面无效' })
  expect(await result.current()).toBe(false)
  expect(toast.error).toHaveBeenCalledWith('页面无效')
  expect(print).not.toHaveBeenCalled()

  rerender({
    ...state,
    status: 'ready',
    signature: measurePaginationSnapshot(layout()).signature,
  })

  expect(await result.current()).toBe(true)

  const iframe = document.createElement('iframe')

  document.body.append(iframe)

  const config = options.mock.lastCall![0]

  await expect(config.print(iframe)).rejects.toThrow(/打印分页已变化/)
  expect(iframe).not.toBeInTheDocument()
  config.onPrintError('print', new Error('缺字重'))
  expect(toast.error).toHaveBeenLastCalledWith('缺字重')
})

it('打印使用本次签名，缺页阻止导出，缩放舍入不阻断且不再逐页测量', async () => {
  const { signature } = measurePaginationSnapshot(layout())

  const state: ResumeDocumentState = {
    fontFamily: 'system-ui',
    fontWeights: [400],
    error: null,
    status: 'ready',
    signature,
  }

  renderHook(() =>
    useResumePrint({
      documentState: state,
      contentRef: { current: null },
      documentTitle: '测试',
    }),
  )

  const config = options.mock.lastCall![0]

  const create = () => {
    const frame = document.createElement('iframe')

    document.body.append(frame)

    const root = frame.contentDocument!.createElement('div')

    root.dataset.resumeDocument = ''
    root.dataset.layoutSignature = JSON.stringify(signature)
    frame.contentDocument!.body.append(root)

    return { frame, root }
  }

  const missing = create()

  await expect(config.print(missing.frame)).rejects.toThrow('打印分页已变化')

  const { frame, root } = create()
  const page = document.createElement('div')

  page.dataset.resumePage = ''
  page.getBoundingClientRect = vi.fn(() => new DOMRect(0, 1, 209, 296))
  root.append(page)

  const print = vi.fn()

  Object.assign(frame.contentWindow!, { print, focus: vi.fn() })
  await config.print(frame)
  expect(print).toHaveBeenCalledOnce()
  expect(page.getBoundingClientRect).not.toHaveBeenCalled()
  expect(frame.isConnected).toBe(true)
  window.dispatchEvent(new Event('pointerdown'))
  expect(frame.isConnected).toBe(false)
})

it('按配置字重核对正文的中文分片，拉丁字体就绪也不能漏掉失败的分片', async () => {
  const source = document.createElement('div')

  source.style.fontFamily = '示例'
  source.style.fontWeight = '700'
  source.textContent = '林知秋'
  document.body.append(source)

  const load = vi.fn(async (font: string, text: string) => {
    if (font.startsWith('700') && text.includes('秋'))
      throw new Error('分片失败')

    return [{}]
  })

  const doc = document.implementation.createHTMLDocument()

  Object.defineProperties(doc, {
    fonts: { value: { load, ready: Promise.resolve(), check: () => true } },
    defaultView: { value: window },
  })

  await expect(
    waitForResumeFont(doc, '示例', [400, 700], source),
  ).rejects.toThrow('分片失败')

  source.remove()
})
