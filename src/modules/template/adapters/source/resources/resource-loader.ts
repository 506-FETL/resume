import type { CachedResource, TemplateResourceCache } from './cache'
import { TemplateResolutionError } from '@/modules/template/domain/errors'
import { MAX_CACHE_RECORDS } from './cache'

const OFFLINE_CATALOG_MAX_AGE = 24 * 60 * 60 * 1000

export function createResourceLoader({
  cache,
  now = Date.now,
}: {
  cache: TemplateResourceCache
  now?: () => number
}) {
  // 磁盘保存原始响应，内存只共享已经校验和解码的只读结果。
  const memory = new Map<string, CachedResource>()
  const pending = new Map<string, Promise<unknown>>()

  function remember(record: CachedResource) {
    memory.delete(record.key)
    memory.set(record.key, record)

    if (memory.size > MAX_CACHE_RECORDS)
      memory.delete(memory.keys().next().value!)
  }

  async function read<T>(
    key: string,
    fetchValue: () => Promise<unknown>,
    validate: (input: unknown) => T | Promise<T>,
    ttl = Infinity,
    force = false,
  ): Promise<T> {
    const cached = memory.get(key)

    if (!force) {
      const request = pending.get(key)

      if (request) return request as Promise<T>
      if (cached && cached.expiresAt > now()) {
        remember(cached)

        return cached.value as T
      }
    }

    async function load() {
      let fallback = cached

      if (!force && !cached) {
        const saved = await cache.get(key)

        if (saved) {
          try {
            const value = await validate(saved.value)

            fallback = { ...saved, value }

            if (pending.get(key) === job) remember(fallback)
            if (saved.expiresAt > now()) return value
          } catch {
            if (pending.get(key) === job) await cache.delete(key)
          }
        }
      }

      let raw: unknown

      try {
        raw = await fetchValue()
      } catch (error) {
        if (
          !force &&
          fallback &&
          now() - fallback.savedAt < OFFLINE_CATALOG_MAX_AGE &&
          error instanceof TemplateResolutionError &&
          error.code === 'LOAD_FAILED'
        )
          return fallback.value as T

        throw error
      }

      const value = await validate(raw)

      if (pending.get(key) === job) {
        const savedAt = now()
        const record = { key, savedAt, expiresAt: savedAt + ttl }

        remember({ ...record, value })
        await cache.set({ ...record, value: raw })
      }

      return value
    }

    const job: Promise<T> = Promise.resolve().then(load)

    pending.set(key, job)

    try {
      return await job
    } finally {
      if (pending.get(key) === job) pending.delete(key)
    }
  }

  return { read }
}
