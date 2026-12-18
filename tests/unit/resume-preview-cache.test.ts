import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createResumePreviewStore } from '@/features/resume-preview/preview-cache-state'
import { resumePreviewKey } from '@/features/resume-preview/preview-types'
import type { PrepareResumePreview } from '@/features/resume-preview/preview-types'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

function previewQueue(prepare: PrepareResumePreview) {
  const store = createResumePreviewStore(prepare)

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

  const prepare = vi.fn<PrepareResumePreview>(async (_, signal) => {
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
  const prepare = vi.fn<PrepareResumePreview>(async (_, signal) => {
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
