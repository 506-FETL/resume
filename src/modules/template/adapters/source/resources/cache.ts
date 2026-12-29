import { backgroundFailure } from '@/lib/diagnostics'
import type { DBSchema, IDBPDatabase } from 'idb'
import { openDB, unwrap } from 'idb'

export interface CachedResource {
  key: string
  value: unknown
  expiresAt: number
  savedAt: number
}

export interface TemplateResourceCache {
  get: (key: string) => Promise<CachedResource | undefined>
  set: (record: CachedResource) => Promise<void>
  delete: (key: string) => Promise<void>
}

interface TemplateCacheDB extends DBSchema {
  resources: {
    key: string
    value: CachedResource
    indexes: { savedAt: number }
  }
}

export const MAX_CACHE_RECORDS = 128

const STORAGE_WAIT_MS = 500

// 私有模式、磁盘配额或 IndexedDB blocked 不阻塞线上读取。
async function bestEffort<T>(operation: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined

  try {
    return await Promise.race([
      operation.catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), STORAGE_WAIT_MS)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export function createTemplateCache(namespace: string): TemplateResourceCache {
  let pending: Promise<IDBPDatabase<TemplateCacheDB>> | undefined

  const database = () => {
    if (typeof indexedDB === 'undefined')
      return Promise.reject(new Error('IndexedDB unavailable'))

    pending ??= openDB<TemplateCacheDB>(
      `resume-public-templates-v3:${namespace}`,
      3,
      {
        upgrade(db, oldVersion) {
          if (oldVersion === 0)
            db.createObjectStore('resources', { keyPath: 'key' }).createIndex(
              'savedAt',
              'savedAt',
            )
          // 保留可离线打开的资源和原索引，只移除旧的用量表。
          if (oldVersion === 2) unwrap(db).deleteObjectStore('usage')
        },
        blocking() {
          pending?.then((db) => db.close()).catch(backgroundFailure.cleanup)
          pending = undefined
        },
        terminated() {
          pending = undefined
        },
      },
    ).catch((error) => {
      pending = undefined

      throw error
    })

    return pending
  }

  return {
    get: (key) =>
      bestEffort(
        database().then((db) => db.get('resources', key)),
        undefined,
      ),
    delete: (key) =>
      bestEffort(
        database().then((db) => db.delete('resources', key)),
        undefined,
      ),
    set: (record) =>
      bestEffort(
        database().then(async (db) => {
          const tx = db.transaction('resources', 'readwrite')

          await Promise.all([tx.done, write()])

          async function write() {
            await tx.store.put(record)

            const excess = (await tx.store.count()) - MAX_CACHE_RECORDS

            if (excess > 0) {
              const oldest = await tx.store
                .index('savedAt')
                .getAllKeys(undefined, excess)

              await Promise.all(oldest.map((key) => tx.store.delete(key)))
            }
          }
        }),
        undefined,
      ),
  }
}
