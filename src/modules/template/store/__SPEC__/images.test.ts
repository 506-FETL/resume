import { it, vi, expect, afterEach, beforeEach } from 'vitest'
import { createTemplateImageStore } from '../images'
import type {
  TemplateSource,
  TemplateAssetRef,
} from '@/modules/template/adapters/source/types'

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: {},
}))

const image: TemplateAssetRef = {
  hash: 'a',
  mimeType: 'image/png',
  width: 16,
  height: 16,
  byteLength: 1,
}

const revoke = vi.fn(),
  decode = vi.fn()

const getAsset = vi.fn(async () => new Blob(['x']))

function create() {
  return createTemplateImageStore({ getAsset } as unknown as TemplateSource)
    .getState
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()

  let count = 0

  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:' + ++count
      static revokeObjectURL = revoke
    },
  )

  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 17
      naturalHeight = 16
      decode = decode
    },
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('同哈希只解码一次，失败释放地址；只有主动重试才重新加载', async () => {
  const get = create()

  decode.mockRejectedValueOnce(new Error('读取失败'))

  const task = get().load(image)

  expect(get().images.a.status).toBe('loading')
  expect(get().load(image, true)).toBe(task)
  await task
  expect(get().images.a.status).toBe('error')
  expect(revoke).toHaveBeenCalledWith('blob:1')
  await get().load(image)
  expect(getAsset).toHaveBeenCalledOnce()
  await get().load(image, true)
  expect(get().images.a).toEqual({ status: 'ready', url: 'blob:2' })
  await get().load(image, true)
  expect(getAsset).toHaveBeenCalledTimes(2)
  await get().load({ ...image, hash: 'slightly-larger', height: 17 })

  expect(get().images['slightly-larger']).toEqual({
    status: 'ready',
    url: 'blob:3',
  })

  expect(revoke).not.toHaveBeenCalledWith('blob:3')
})

it('预览和打印共同持有图像，超过数量限制时保留到最后一次释放及宽限期结束', async () => {
  const get = create()
  const releases = []

  for (let i = 0; i < 65; i++) {
    const hash = String(i)

    releases.push(get().retain(hash, 500))
    await get().load({ ...image, hash })
  }

  const release = get().retain('0')

  releases[0]()
  releases[0]()
  release()
  vi.advanceTimersByTime(499)
  expect(revoke).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(get().images['0']).toBeUndefined()
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:1')
  expect(Object.keys(get().images)).toHaveLength(64)
})

it('解码后内存占用超过预算时，最后一个使用者退出即释放', async () => {
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 4096
      naturalHeight = 4096
      decode = decode
    },
  )

  const get = create()
  const release = get().retain('a')

  await get().load({ ...image, width: 4096, height: 4096 })
  expect(get().images.a.status).toBe('ready')
  release()
  expect(get().images).toEqual({})
})
