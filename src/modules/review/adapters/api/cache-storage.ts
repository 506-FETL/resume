import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import type {
  CachePorts,
  CommentCacheEntry,
  CommentCacheStorage,
} from '../../application/cache/types'

interface ResumeCommentCacheSchema extends DBSchema {
  bootstrap: {
    key: string
    value: CommentCacheEntry
    indexes: { principalKey: string }
  }
}

function bindDatabase(
  database: IDBPDatabase<ResumeCommentCacheSchema>,
): CommentCacheStorage {
  return {
    read: (key) => database.get('bootstrap', key),
    async change(key, update) {
      const transaction = database.transaction('bootstrap', 'readwrite')
      const current = await transaction.store.get(key)
      const next = update(current)

      if (next) await transaction.store.put(next)

      await transaction.done
    },
    remove: (key) => database.delete('bootstrap', key),
    async removePrincipal(principalKey) {
      const transaction = database.transaction('bootstrap', 'readwrite')

      let cursor = await transaction.store
        .index('principalKey')
        .openCursor(principalKey)

      while (cursor) {
        await cursor.delete()
        cursor = await cursor.continue()
      }

      await transaction.done
    },
  }
}

let databasePromise: Promise<CommentCacheStorage> | null = null

function open() {
  if (typeof indexedDB === 'undefined') return null

  databasePromise ??= openDB<ResumeCommentCacheSchema>(
    'resume-comment-cache-v1',
    1,
    {
      upgrade(database) {
        const store = database.createObjectStore('bootstrap', {
          keyPath: 'key',
        })

        store.createIndex('principalKey', 'principalKey')
      },
    },
  ).then(bindDatabase)

  return databasePromise
}

export const cacheStorage: CachePorts = {
  now: () => Date.now(),
  open,
  local: () => (typeof localStorage === 'undefined' ? undefined : localStorage),
}
