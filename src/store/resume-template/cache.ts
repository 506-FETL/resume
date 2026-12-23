import type { ResourceState } from './types'
import { cachedResourceBytes } from './resource-bytes'
import {
  MAX_CACHE_BYTES,
  resourceBytes,
} from '@/modules/template/domain/resource-budget'

export function createCache(isRetained: (key: string) => boolean) {
  function update<T>(
    resources: Record<string, ResourceState<T>>,
    key: string,
    value: ResourceState<T>,
    kind: string,
  ) {
    const next = { ...resources }

    delete next[key]
    next[key] = value

    const keys = Object.keys(next)
    let count = keys.length
    // 键数组与对象的括号、逗号字节数相同，对象每个键还需要一个冒号。
    let bytes = resourceBytes(keys) + count

    for (const entry of keys) bytes += cachedResourceBytes(next[entry])

    for (const candidate of keys) {
      if (count <= 96 && bytes <= MAX_CACHE_BYTES) break
      if (isRetained(`${kind}:${candidate}`)) continue

      bytes -= cachedResourceBytes(next[candidate])
      count--
      delete next[candidate]
    }

    // 活动资源上限 64；加载与非活动资源在预算内按最近写入顺序回收。
    return next
  }

  return update
}
