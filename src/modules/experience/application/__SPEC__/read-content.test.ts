import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { readExperienceContent as read } from '@/modules/experience/flows/read-content'

const { store, listeners } = vi.hoisted(() => {
  const store = { generation: 1, revision: 1, read: vi.fn(), original: vi.fn() }
  const listeners = new Set<(state: typeof store) => void>()

  return { store, listeners }
})

vi.mock('@/modules/experience/flows/sources', () => ({
  useExperienceSourcesStore: {
    getState: () => store,
    subscribe: (listener: (state: typeof store) => void) => {
      listeners.add(listener)

      return () => listeners.delete(listener)
    },
  },
}))

const target = { sourceId: 'cv' }

const page = (offset = 0, count = 81) => ({
  version: { id: 'v1', blockCount: count, fileName: 'cv.txt' },
  blocks: Array.from({ length: Math.min(20, count - offset) }, (_, i) => ({
    id: String(offset + i),
  })),
  hasMore: offset + 20 < count,
})

beforeEach(() => {
  vi.resetAllMocks()
  store.read.mockImplementation(async (_id, _v, offset) => page(offset))
  store.original.mockResolvedValue(new Blob(['甲\n\n乙\n\n丙']))
})

afterEach(() => {
  expect(listeners.size).toBe(0)
})

it('全文固定首次返回的版本，最多并发三页，保留原文顺序', async () => {
  const onMetadata = vi.fn()

  let active = 0,
    peak = 0

  store.read.mockImplementation(async (_id, _v, offset) => {
    active++
    peak = Math.max(peak, active)
    await Promise.resolve()
    active--

    return page(offset)
  })

  const result = await read({ ...target, all: true, refresh: true, onMetadata })

  expect(onMetadata).toHaveBeenCalledWith(page())
  expect(peak).toBe(3)

  expect(store.read.mock.calls.slice(1)).toEqual(
    [20, 40, 60, 80].map((i) => ['cv', 'v1', i]),
  )

  expect(result.blocks.map((b) => b.id)).toEqual(
    Array.from({ length: 81 }, (_, i) => String(i)),
  )

  expect(result.hasMore).toBe(false)
  expect(store.original).not.toHaveBeenCalled()
})

it('首批命中的引用直接返回，页外引用单独请求', async () => {
  const partial = await read({ ...target, limit: 2 })

  expect(partial.blocks).toHaveLength(2)
  expect(partial.hasMore).toBe(true)

  const local = await read({ ...target, blockIds: ['3', '5'] })

  expect(local.blocks).toEqual([{ id: '3' }, { id: '5' }])
  expect(local.hasMore).toBe(false)
  expect(store.read).toHaveBeenCalledTimes(2)
  store.read.mockResolvedValueOnce(page()).mockResolvedValueOnce(page(80))

  expect((await read({ ...target, blockIds: ['80'] })).blocks).toEqual([
    { id: '80' },
  ])

  expect(store.read).toHaveBeenLastCalledWith(
    'cv',
    'v1',
    0,
    undefined,
    ['80'],
    20,
  )
})

it('共享原件解析，一个读者取消不影响另一个，失效段落必须报错', async () => {
  const blob = await store.original()
  const controller = new AbortController()

  const bytes = vi
    .spyOn(blob as Blob, 'arrayBuffer')
    .mockImplementationOnce(async () => {
      controller.abort()

      return new TextEncoder().encode('甲\n\n乙\n\n丙').buffer
    })

  store.read.mockResolvedValue(page(0, 0))

  const pending = read({ ...target, signal: controller.signal })
  const task = read({ ...target, offset: 1, limit: 1 })

  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })

  const result = await task

  expect(result).toMatchObject({
    version: { blockCount: 3, textLength: 7 },
    blocks: [{ text: '乙', id: 'f1-b0002' }],
    hasMore: true,
  })

  await expect(read({ ...target, blockIds: ['missing'] })).rejects.toThrow(
    '原文段落不存在',
  )

  expect((await read({ ...target, all: true })).blocks).toHaveLength(3)
  expect(bytes).toHaveBeenCalledOnce()
})

it.each(['generation', 'revision'])(
  '变化 %s 终止在途原件解析，失败不缓存',
  async (key) => {
    store.read.mockResolvedValue(page(0, 0))

    const blob: Blob = await store.original()

    const bytes = vi
      .spyOn(blob, 'arrayBuffer')
      .mockImplementationOnce(async () => {
        listeners.forEach((fn) => fn({ ...store, [key]: 2 }))

        return new ArrayBuffer(0)
      })

    await expect(read(target)).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(listeners.size).toBe(0), { interval: 1 })
    expect((await read(target)).blocks).toHaveLength(3)
    expect(bytes).toHaveBeenCalledTimes(2)
  },
)
