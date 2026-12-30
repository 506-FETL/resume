import type { TemplateResourceCache } from './cache'
import { TemplateResolutionError } from '@/modules/template/domain/errors'

const OFFLINE_CATALOG_MAX_AGE = 24 * 60 * 60 * 1000

export function createResourceLoader({
  cache,
  now = Date.now,
}: {
  cache: TemplateResourceCache
  now?: () => number
}) {
  async function read<T>(
    key: string,
    fetchValue: () => Promise<unknown>,
    validate: (input: unknown) => T | Promise<T>,
    kind: 'version' | 'catalog' = 'version',
    force = false,
  ): Promise<T> {
    const saved = force ? undefined : await cache.get(key)

    if (saved && kind === 'version') {
      try {
        return await validate(saved.value)
      } catch {
        await cache.delete(key)
      }
    }

    let raw: unknown

    try {
      raw = await fetchValue()
    } catch (error) {
      if (
        saved &&
        kind === 'catalog' &&
        now() - saved.savedAt < OFFLINE_CATALOG_MAX_AGE &&
        error instanceof TemplateResolutionError &&
        error.code === 'LOAD_FAILED'
      )
        return validate(saved.value)

      throw error
    }

    const value = await validate(raw)
    const savedAt = now()

    cache.set({ key, value: raw, savedAt })

    return value
  }

  return { read }
}
