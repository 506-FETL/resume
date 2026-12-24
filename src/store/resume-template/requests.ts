import type { ResourceState } from './types'
import { asTemplateError } from '@/modules/template/domain/errors'

export function createRequests() {
  let sequence = 0
  const pending = new Map<string, { id: number; promise: Promise<void> }>()

  function load<T>(
    key: string,
    current: ResourceState<T> | undefined,
    read: () => Promise<T>,
    write: (value: ResourceState<T>) => void,
    force = false,
  ): Promise<void> {
    if (!force && current?.status === 'ready') return Promise.resolve()

    const existing = pending.get(key)

    if (!force && existing) return existing.promise

    const id = ++sequence

    write({ status: 'loading', requestId: id })

    const promise = Promise.resolve()
      .then(read)
      .then(
        (data) => {
          if (pending.get(key)?.id === id) write({ status: 'ready', data })
        },
        (error: unknown) => {
          if (pending.get(key)?.id === id)
            write({ status: 'error', error: asTemplateError(error) })
        },
      )
      .finally(() => {
        if (pending.get(key)?.id === id) pending.delete(key)
      })

    pending.set(key, { id, promise })

    return promise
  }

  return load
}
