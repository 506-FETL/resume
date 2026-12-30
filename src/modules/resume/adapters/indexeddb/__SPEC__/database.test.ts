import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import {
  DB_NAME,
  DB_VERSION,
  OPTION_KEY,
  dbInstance,
  getDB,
} from '../storage/database'
import { countOfflineResumes } from '../read-model'

const open = vi.hoisted(() => vi.fn())

vi.mock('idb', () => ({ openDB: open }))

function connection(version = DB_VERSION) {
  const indexes = new Map<
    string,
    { keyPath: string | string[]; unique: boolean }
  >()

  const createIndex = vi.fn((name: string, keyPath: string | string[]) =>
    indexes.set(name, { keyPath, unique: false }),
  )

  const store = {
    keyPath: 'resume_id',
    put: vi.fn(),
    createIndex,
    indexNames: { contains: (key: string) => indexes.has(key) },
    index: (key: string) => ({
      ...indexes.get(key),
      getAll: vi.fn().mockResolvedValue([]),
    }),
  }

  const tx = { objectStore: () => store, store, done: Promise.resolve() }

  const db = {
    transaction: () => tx,
    createObjectStore: vi.fn(() => store),
    version,
    count: vi.fn(),
    close: vi.fn(),
  }

  for (const key of [
    'created_at',
    'updated_at',
    'parent_resume_id',
    'derived_status',
    'display_name',
    'description',
  ])
    createIndex(key, key)
  createIndex('option_metadata', OPTION_KEY)
  createIndex.mockClear()

  return { db, tx, indexes, store }
}

beforeEach(() => {
  open.mockReset()
})

function emit(
  connection: NonNullable<typeof dbInstance>,
  event: 'close' | 'versionchange',
) {
  const handler =
    event === 'close' ? connection.onclose : connection.onversionchange

  if (handler) Reflect.apply(handler, connection, [new Event(event)])
}

afterEach(() => {
  dbInstance?.close()

  if (dbInstance) emit(dbInstance, 'close')
})

it('新库串行升级到当前版本，并发打开只创建一个连接', async () => {
  const { db, tx, store, indexes } = connection()

  indexes.clear()

  open.mockImplementationOnce(async (_, version, { upgrade }) => {
    upgrade(db, 0, version, tx)

    return db
  })

  const first = getDB()

  expect(getDB()).toBe(first)
  await expect(first).resolves.toBe(db)
  await expect(getDB()).resolves.toBe(db)
  expect(open).toHaveBeenCalledOnce()

  expect(db.createObjectStore).toHaveBeenCalledWith('resumes', {
    keyPath: 'resume_id',
  })

  expect(store.createIndex).toHaveBeenCalledTimes(7)
  expect(store.createIndex).toHaveBeenCalledWith('option_metadata', OPTION_KEY)
  db.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1)
  expect(await countOfflineResumes()).toBe(0)
  expect(await countOfflineResumes()).toBe(1)
})

it('打开旧库只把中断的派生任务标为失败，保留副本正文', async () => {
  const { db, store } = connection()

  const row = {
    resume_id: 'local-variant',
    data: { basics: { name: '原稿' } },
    derived_status: 'generating',
  }

  const getAll = vi.fn().mockResolvedValue([row])
  const index = store.index

  store.index = (key) =>
    key === 'derived_status' ? { ...index(key), getAll } : index(key)

  open.mockResolvedValueOnce(db)

  await getDB()

  expect(getAll).toHaveBeenCalledWith('generating')

  expect(store.put).toHaveBeenCalledExactlyOnceWith({
    ...row,
    derived_status: 'failed',
  })
})

const versionError = new DOMException('已有较高版本', 'VersionError')

it('历史高版本只增补缺失索引，收到其他窗口的升级通知后释放连接', async () => {
  const { db, indexes, store, tx } = connection(9)

  indexes.delete('description')
  indexes.delete('option_metadata')

  const upgraded = connection(10).db

  open
    .mockRejectedValueOnce(versionError)
    .mockResolvedValueOnce(db)
    .mockImplementationOnce(async (_, version, { upgrade }) => {
      upgrade(db, 9, version, tx)

      return upgraded
    })

  const handle = await getDB()

  expect(open).toHaveBeenNthCalledWith(2, DB_NAME)
  expect(open).toHaveBeenNthCalledWith(3, DB_NAME, 10, expect.anything())
  expect(db.close).toHaveBeenCalledOnce()

  expect(store.createIndex.mock.calls).toEqual([
    ['description', 'description'],
    ['option_metadata', OPTION_KEY],
  ])

  emit(handle, 'versionchange')
  expect(upgraded.close).toHaveBeenCalledOnce()
  expect(dbInstance).toBeNull()
})

it('兼容的历史版本保持原连接，意外关闭后允许重新打开', async () => {
  const { db } = connection(12)
  const next = connection(12).db

  open
    .mockRejectedValueOnce(versionError)
    .mockResolvedValueOnce(db)
    .mockResolvedValueOnce(next)

  const handle = await getDB()

  expect(handle).toBe(db)
  emit(handle, 'close')
  await expect(getDB()).resolves.toBe(next)
  emit(handle, 'close')
  expect(dbInstance).toBe(next)
})

it.each(['updated_at', 'display_name'])(
  '拒绝不兼容的 %s 索引并保留已有数据',
  async (key) => {
    const { db, indexes, store } = connection(7)

    indexes.set(key, { keyPath: key, unique: true })
    open.mockRejectedValueOnce(versionError).mockResolvedValueOnce(db)
    await expect(getDB()).rejects.toThrow('不兼容，已有数据已保留')
    expect(db.close).toHaveBeenCalledOnce()
    expect(store.createIndex).not.toHaveBeenCalled()
    expect(dbInstance).toBeNull()
  },
)

it('非版本错误不触发降级，无法读库时也不推断空库', async () => {
  open.mockRejectedValueOnce(new Error('不可用'))
  await expect(countOfflineResumes()).rejects.toThrow()
  expect(open).toHaveBeenCalledOnce()

  const { db } = connection()

  open.mockResolvedValueOnce(db)
  await expect(getDB()).resolves.toBe(db)
})
