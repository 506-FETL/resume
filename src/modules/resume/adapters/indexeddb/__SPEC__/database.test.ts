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
    transaction: vi.fn(() => tx),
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

  open.mockImplementationOnce(async (_, version, { upgrade }) => {
    await upgrade(db, 4, version, { objectStore: () => store })

    return db
  })

  await getDB()

  expect(getAll).toHaveBeenCalledWith('generating')

  expect(store.put).toHaveBeenCalledExactlyOnceWith({
    ...row,
    derived_status: 'failed',
  })
})

it('按固定版本一次补齐旧库缺失的索引，并在其他窗口升级时释放连接', async () => {
  const { db, indexes, store, tx } = connection()

  indexes.delete('description')
  indexes.delete('option_metadata')

  open.mockImplementationOnce(async (_, version, { upgrade }) => {
    await upgrade(db, 9, version, tx)

    return db
  })

  const handle = await getDB()

  expect(open).toHaveBeenCalledExactlyOnceWith(
    DB_NAME,
    DB_VERSION,
    expect.anything(),
  )

  expect(store.createIndex.mock.calls).toEqual([
    ['description', 'description'],
    ['option_metadata', OPTION_KEY],
  ])

  emit(handle, 'versionchange')
  expect(db.close).toHaveBeenCalledOnce()
  expect(dbInstance).toBeNull()
})

it('同版本打开不创建读写事务，意外关闭后允许重新打开', async () => {
  const { db } = connection()
  const next = connection().db

  open.mockResolvedValueOnce(db).mockResolvedValueOnce(next)

  const handle = await getDB()

  expect(handle).toBe(db)
  expect(db.transaction).not.toHaveBeenCalled()
  emit(handle, 'close')
  await expect(getDB()).resolves.toBe(next)
  emit(handle, 'close')
  await expect(getDB()).resolves.toBe(next)
})

it('非版本错误不触发降级，无法读库时也不推断空库', async () => {
  open.mockRejectedValueOnce(new Error('不可用'))
  await expect(countOfflineResumes()).rejects.toThrow()
  expect(open).toHaveBeenCalledOnce()

  const { db } = connection()

  open.mockResolvedValueOnce(db)
  await expect(getDB()).resolves.toBe(db)
})
