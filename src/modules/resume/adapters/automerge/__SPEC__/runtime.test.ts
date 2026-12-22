import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { destroyAutomergeRepo, getAutomergeRepo } from '../repo/repo-instance'
import { AUTOMERGE_STORAGE_KEY } from '../shared/constants'

const io = vi.hoisted(() => ({
  init: vi.fn(),
  fetch: vi.fn(),
  config: vi.fn(),
  storage: vi.fn(),
  disconnect: vi.fn(),
}))

vi.mock('@automerge/automerge/slim', () => ({ initializeWasm: io.init }))

vi.mock('@automerge/automerge/automerge.wasm?url', () => ({
  default: '/local.wasm',
}))

vi.mock('@automerge/automerge-repo', () => ({
  Repo: class {
    networkSubsystem = { disconnect: io.disconnect }
    constructor(config: unknown) {
      io.config(config)
    }
  },
}))

vi.mock('@automerge/automerge-repo-storage-indexeddb', () => ({
  IndexedDBStorageAdapter: class {
    constructor(key: string) {
      io.storage(key)
    }
  },
}))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubGlobal('fetch', io.fetch)
  vi.stubEnv('HOST_COMPRESSES_WASM', '')
})

afterEach(() => {
  destroyAutomergeRepo()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('解压托管的 gzip 副本并将原始字节交给初始化器', async () => {
  const bytes = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])

  const stream = new Response(bytes).body!.pipeThrough(
    new CompressionStream('gzip'),
  )

  io.fetch.mockResolvedValueOnce(new Response(stream))
  await import('../runtime')
  expect(io.fetch).toHaveBeenCalledWith('/local.wasm.gz.bin')
  expect(io.init).toHaveBeenCalledWith(bytes)
})

it('静态副本缺失时回退到同版原文件', async () => {
  io.fetch.mockRejectedValueOnce(new Error('不可用'))
  await import('../runtime')
  expect(io.fetch).toHaveBeenCalledOnce()
  expect(io.init).toHaveBeenCalledWith('/local.wasm')
})

it('不支持解压时跳过压缩请求', async () => {
  vi.stubGlobal('DecompressionStream', undefined)
  await import('../runtime')
  expect(io.fetch).not.toHaveBeenCalled()
  expect(io.init).toHaveBeenCalledWith('/local.wasm')
})

it('同一简历复用仓库，切换时即使断开失败也不复用旧网络', async () => {
  const first = getAutomergeRepo('a')

  expect(getAutomergeRepo()).toBe(first)
  expect(getAutomergeRepo('a')).toBe(first)
  expect(io.storage).toHaveBeenCalledWith(AUTOMERGE_STORAGE_KEY)
  expect(await io.config.mock.calls[0][0].sharePolicy()).toBe(true)

  io.disconnect.mockImplementationOnce(() => {
    throw new Error('连接已断开')
  })

  expect(getAutomergeRepo('b')).not.toBe(first)
  expect(io.disconnect).toHaveBeenCalledOnce()
  destroyAutomergeRepo()
  destroyAutomergeRepo()
  expect(io.disconnect).toHaveBeenCalledTimes(2)
})
