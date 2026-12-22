import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createResumePreviewStore } from '@/features/resume-preview/preview-cache-state'
import { resumePreviewKey } from '@/features/resume-preview/preview-types'
import type {
  PrepareResumePreview,
  RenderResumePreview,
} from '@/features/resume-preview/preview-types'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

type Prepare = (
  ...args: Parameters<PrepareResumePreview>
) => Promise<RenderResumePreview>

function previewQueue(prepare: Prepare) {
  const store = createResumePreviewStore((...args) => ({
    ready: prepare(...args),
    bytes: 0,
    warmFont: vi.fn(),
  }))

  const request = (resumeId: string) => ({
    resumeId,
    updatedAt: '2026-12-17',
    accountId: store.getState().accountId,
  })

  return {
    show: (id: string) => store.getState().acquire(request(id)),
    status: (id: string) =>
      store.getState().entries[resumePreviewKey(request(id))]?.status,
    reset: store.getState().resetAccount,
  }
}

const paper = { html: '', width: 210, height: 297, bytes: 0, objectUrls: [] }

it('滚过两份慢简历后立即服务新卡片，取消不会留下失败提示', async () => {
  const cancelled: string[] = []
  const render = vi.fn(async () => paper)

  const { show, status } = previewQueue(async ({ resumeId }, signal) => {
    if (resumeId !== 'C')
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 2000)

        signal.addEventListener('abort', () => {
          clearTimeout(timer)
          cancelled.push(resumeId)
          reject(signal.reason)
        })
      })

    return render
  })

  const leaveA = show('A')
  const leaveB = show('B')

  show('C')
  leaveA()
  leaveB()
  await vi.advanceTimersByTimeAsync(100)

  expect(status('C')).toBe('ready')
  expect(cancelled).toEqual(['A', 'B'])
  expect(status('A')).toBeUndefined()
  expect(status('B')).toBeUndefined()
  expect(render).toHaveBeenCalledTimes(1)
})

it('严格模式重挂和短暂离开后接续同一份准备，成品可复用', async () => {
  const render = vi.fn(async () => paper)

  const prepare = vi.fn<Prepare>(async (_, signal) => {
    await new Promise((resolve) => setTimeout(resolve, 10))

    signal.throwIfAborted()

    return render
  })

  const { show, status } = previewQueue(prepare)

  show('A')()

  const leave = show('A')

  leave()
  await vi.advanceTimersByTimeAsync(20)

  const leaveAgain = show('A')

  await vi.advanceTimersByTimeAsync(100)
  expect(status('A')).toBe('ready')
  leaveAgain()
  show('A')
  expect(prepare).toHaveBeenCalledTimes(1)
  expect(render).toHaveBeenCalledTimes(1)
})

it('卡片离屏时，仍打开的放大预览可以继续读取', async () => {
  const prepare = vi.fn<Prepare>(async (_, signal) => {
    await new Promise((resolve) => setTimeout(resolve, 150))
    signal.throwIfAborted()

    return async () => paper
  })

  const { show, status } = previewQueue(prepare)
  const leave = show('A')
  const close = show('A')

  leave()
  await vi.advanceTimersByTimeAsync(200)
  expect(status('A')).toBe('ready')
  expect(prepare).toHaveBeenCalledTimes(1)
  close()
})

it('底层读取无法中止时仍最多准备两份，撤销后重进同一张卡会重新准备', async () => {
  const render = vi.fn(async () => paper)
  const reads: string[] = []

  const { show, status } = previewQueue(async ({ resumeId }, signal) => {
    reads.push(resumeId)
    await new Promise((resolve) => setTimeout(resolve, 200))
    signal.throwIfAborted()

    return render
  })

  const leave = show('A')

  show('B')
  leave()
  await vi.advanceTimersByTimeAsync(100)
  show('C')
  show('A')
  expect(reads).toEqual(['A', 'B'])

  await vi.advanceTimersByTimeAsync(400)
  expect(reads.sort()).toEqual(['A', 'A', 'B', 'C'])
  expect(render).toHaveBeenCalledTimes(3)
  expect(status('A')).toBe('ready')
  expect(status('B')).toBe('ready')
  expect(status('C')).toBe('ready')
})

it('跨账户的迟到结果和旧释放回调不会更改新账户的预览', async () => {
  const render = vi.fn(async () => paper)

  const { show, status, reset } = previewQueue(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150))

    return render
  })

  const leave = show('A')

  show('B')()
  reset('owner')
  show('A')
  leave()
  await vi.advanceTimersByTimeAsync(200)
  expect(status('A')).toBe('ready')
  expect(status('B')).toBeUndefined()
  expect(render).toHaveBeenCalledTimes(1)
})

it('预览准备失败后终止同一卡片其余在途工作，保留重试状态', async () => {
  const cancelled = vi.fn()

  const { show, status } = previewQueue(async (_, signal) => {
    signal.addEventListener('abort', cancelled)

    throw new Error('排版分包未到达')
  })

  show('A')
  await vi.advanceTimersByTimeAsync(1)
  expect(cancelled).toHaveBeenCalledTimes(1)
  expect(status('A')).toBe('error')
})

const original = { resumeId: 'A', updatedAt: '2026-12-22', accountId: null }
const thumbnail = { ...original, thumbnail: true }

it('缩略图和放大共用在途正文，卡片离屏后放大继续按原字体排版', async () => {
  const warmFont = vi.fn()
  const render = vi.fn(async () => paper)

  const prepare = vi.fn<PrepareResumePreview>((_, signal) => ({
    bytes: 0,
    warmFont,
    ready: new Promise<RenderResumePreview>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason))
      setTimeout(() => resolve(render), 150)
    }),
  }))

  const store = createResumePreviewStore(prepare)
  const leave = store.getState().acquire(thumbnail)

  expect(warmFont).not.toHaveBeenCalled()
  store.getState().acquire(original)
  leave()
  await vi.advanceTimersByTimeAsync(200)
  expect(prepare).toHaveBeenCalledTimes(1)
  expect(warmFont).toHaveBeenCalledTimes(1)

  expect(render).toHaveBeenCalledExactlyOnceWith(
    false,
    expect.any(AbortSignal),
    false,
  )

  expect(store.getState().entries[resumePreviewKey(original)].status).toBe(
    'ready',
  )

  expect(store.getState().entries[resumePreviewKey(thumbnail)]).toBeUndefined()
})

it('两种字体的纸页可分别复用，换版与切换账户后重新取正文', async () => {
  const render = vi.fn(async (small: boolean) => ({
    ...paper,
    html: small ? '系统字体' : '原字体',
  }))

  const prepare = vi.fn(() => ({
    bytes: 0,
    warmFont: vi.fn(),
    ready: Promise.resolve(render),
  }))

  const store = createResumePreviewStore(prepare)
  const { acquire, resetAccount } = store.getState()

  for (const request of [thumbnail, original, thumbnail, original]) {
    const release = acquire(request)

    await vi.advanceTimersByTimeAsync(1)

    expect(store.getState().entries[resumePreviewKey(request)]).toMatchObject({
      status: 'ready',
      paper: { html: request === thumbnail ? '系统字体' : '原字体' },
    })

    release()
  }

  expect(prepare).toHaveBeenCalledTimes(1)
  expect(render).toHaveBeenCalledTimes(2)

  const newer = { ...thumbnail, updatedAt: '2026-12-23' }

  acquire(newer)
  await vi.advanceTimersByTimeAsync(1)

  expect(Object.keys(store.getState().entries)).toEqual([
    resumePreviewKey(newer),
  ])

  expect(prepare).toHaveBeenCalledTimes(2)
  resetAccount('owner')
  resetAccount(null)
  acquire(newer)
  await vi.advanceTimersByTimeAsync(1)
  expect(prepare).toHaveBeenCalledTimes(3)
})

it('放大失败可独立重试，保留已排好的缩略图', async () => {
  const render = vi
    .fn<RenderResumePreview>()
    .mockResolvedValueOnce(paper)
    .mockRejectedValueOnce(new Error('字体加载失败'))
    .mockResolvedValueOnce(paper)

  const prepare = vi.fn(() => ({
    bytes: 0,
    warmFont: vi.fn(),
    ready: Promise.resolve(render),
  }))

  const store = createResumePreviewStore(prepare)
  const { acquire, retry } = store.getState()
  const key = resumePreviewKey(original)

  acquire(thumbnail)
  await vi.advanceTimersByTimeAsync(1)
  acquire(original)
  await vi.advanceTimersByTimeAsync(1)
  expect(store.getState().entries[key].status).toBe('error')

  expect(store.getState().entries[resumePreviewKey(thumbnail)].status).toBe(
    'ready',
  )

  retry(key)
  await vi.advanceTimersByTimeAsync(1)
  expect(store.getState().entries[key].status).toBe('ready')
  expect(prepare).toHaveBeenCalledTimes(1)
  expect(render).toHaveBeenLastCalledWith(false, expect.any(AbortSignal), true)
})

it('两份慢请求占满队列时，已有缩略图可立即用原字体排版', async () => {
  const prepare = vi.fn<PrepareResumePreview>(({ resumeId }) => ({
    bytes: 0,
    warmFont: vi.fn(),
    ready:
      resumeId === 'A'
        ? Promise.resolve(async () => paper)
        : new Promise(() => {}),
  }))

  const store = createResumePreviewStore(prepare)
  const { acquire } = store.getState()

  acquire(thumbnail)
  await vi.advanceTimersByTimeAsync(1)
  acquire({ ...thumbnail, resumeId: 'B' })
  acquire({ ...thumbnail, resumeId: 'C' })
  acquire(original)
  await vi.advanceTimersByTimeAsync(1)

  expect(store.getState().entries[resumePreviewKey(original)].status).toBe(
    'ready',
  )

  expect(prepare).toHaveBeenCalledTimes(3)
})

it('两种纸页共用一份正文预算，超出总容量时同步淘汰正文', async () => {
  const prepare = vi.fn(() => ({
    bytes: 20 * 1024 * 1024,
    warmFont: vi.fn(),
    ready: Promise.resolve(async () => paper),
  }))

  const store = createResumePreviewStore(prepare)
  const { acquire } = store.getState()

  for (const request of [
    thumbnail,
    original,
    { ...thumbnail, resumeId: 'B' },
  ]) {
    const release = acquire(request)

    await vi.advanceTimersByTimeAsync(1)
    release()

    if (request === original)
      expect(Object.keys(store.getState().entries)).toHaveLength(2)
  }

  expect(store.getState().entries[resumePreviewKey(thumbnail)]).toBeUndefined()
  expect(store.getState().entries[resumePreviewKey(original)]).toBeUndefined()
  acquire(thumbnail)
  await vi.advanceTimersByTimeAsync(1)
  expect(prepare).toHaveBeenCalledTimes(3)
})
