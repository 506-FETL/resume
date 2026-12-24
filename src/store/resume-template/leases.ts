import type { TemplateSource } from '@/modules/template/contracts/source'
import { TemplateResolutionError as ResourceError } from '@/modules/template/domain/errors'

export function createLeases(source: TemplateSource) {
  const retained = new Map<string, number>()
  const sourceReleases = new Map<string, () => void>()

  function retain(key: string, sourceKey: string) {
    if (!retained.has(key) && retained.size >= 64)
      throw new ResourceError(
        'LOAD_FAILED',
        '同时使用的模板资源过多，请关闭部分预览后重试',
      )
    if (!sourceReleases.has(key))
      sourceReleases.set(key, source.retainResource(sourceKey))

    retained.set(key, (retained.get(key) ?? 0) + 1)

    let released = false

    return () => {
      if (released) return

      released = true

      const count = (retained.get(key) ?? 1) - 1

      if (count > 0) {
        retained.set(key, count)
      } else {
        retained.delete(key)
        sourceReleases.get(key)?.()
        sourceReleases.delete(key)
      }
    }
  }

  return { retain, has: (key: string) => retained.has(key) }
}
