import type { CachedResource, TemplateResourceCache } from './cache'
import { TemplateResolutionError } from '@/modules/template/domain/errors'
import { record as log } from '@/lib/diagnostics'

const OFFLINE_CATALOG_MAX_AGE = 24 * 60 * 60 * 1000
const MEMORY_LIMIT = 128

export function createResourceLoader({
  cache,
  now = Date.now,
}: {
  cache: TemplateResourceCache
  now?: () => number
}) {
  const memory = new Map<string, CachedResource>()
  const pending = new Map<string, Promise<unknown>>()
  const writes = new Map<string, Promise<void>>()

  function remember(record: CachedResource) {
    memory.delete(record.key)
    memory.set(record.key, record)

    if (memory.size > MEMORY_LIMIT) {
      const oldest = memory.keys().next().value

      if (oldest !== undefined) memory.delete(oldest)
    }
  }

  async function read<T>(
    key: string,
    fetchValue: () => Promise<unknown>,
    validate: (input: unknown) => T | Promise<T>,
    ttl = Infinity,
    force = false,
  ): Promise<T> {
    let request = pending.get(key)

    if (!request || force) {
      const job: Promise<unknown> = Promise.resolve()
        .then(async () => {
          const saved = memory.get(key) ?? (await cache.get(key))
          let fallback: T | undefined

          if (saved) {
            try {
              fallback = await validate(saved.value)

              if (!force && saved.expiresAt > now()) {
                if (pending.get(key) === job) remember(saved)

                return fallback
              }
            } catch {
              if (pending.get(key) === job) {
                memory.delete(key)
                await cache.delete(key)
              }
            }
          }

          let value: unknown

          try {
            value = await fetchValue()
          } catch (error) {
            // 仅网络失败可以复用有限期旧目录；非法资源／缺版本绝不回退。
            if (
              !force &&
              fallback !== undefined &&
              saved &&
              now() - saved.savedAt < OFFLINE_CATALOG_MAX_AGE &&
              error instanceof TemplateResolutionError &&
              error.code === 'LOAD_FAILED'
            ) {
              return fallback
            }

            throw error
          }

          const result = await validate(value)
          const record = { key, value, savedAt: now(), expiresAt: now() + ttl }

          if (pending.get(key) === job) {
            remember(record)

            const previous = writes.get(key) ?? Promise.resolve()

            const write = previous
              .catch(() => log('save', 'failed'))
              .then(async () => {
                if (pending.get(key) === job) await cache.set(record)
              })

            writes.set(key, write)

            try {
              await write
            } finally {
              if (writes.get(key) === write) writes.delete(key)
            }
          }

          return result
        })
        .finally(() => {
          if (pending.get(key) === job) pending.delete(key)
        })

      request = job
      pending.set(key, request)
    }

    return structuredClone(await request) as T
  }

  return { read }
}
