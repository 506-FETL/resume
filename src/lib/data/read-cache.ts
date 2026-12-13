interface ReadCacheOptions {
  ttlMs: number
  capacity: number
}

export class ReadCache<Key, Value> {
  private readonly options: ReadCacheOptions
  private generation = 0
  private pending = new Map<Key, Promise<Value>>()
  private results = new Map<Key, { promise: Promise<Value>; expires: number }>()

  constructor(options: ReadCacheOptions) {
    this.options = options
  }

  read(key: Key, fetch: () => Promise<Value>): Promise<Value> {
    const cached = this.results.get(key)

    if (cached && cached.expires > Date.now()) return cached.promise
    if (cached) this.results.delete(key)

    const pending = this.pending.get(key)

    if (pending) return pending

    const generation = this.generation

    const request: Promise<Value> = fetch().then(
      (value): Value | Promise<Value> => {
        // 换账户后不再发起旧读取。同一账户写后失效时，原调用方也要拿到新结果。
        if (generation !== this.generation) return value
        if (this.pending.get(key) !== request) return this.read(key, fetch)

        this.pending.delete(key)

        this.results.set(key, {
          promise: request,
          expires: Date.now() + this.options.ttlMs,
        })

        if (this.results.size > this.options.capacity)
          this.results.delete(this.results.keys().next().value!)

        return value
      },
      (error: unknown) => {
        if (this.pending.get(key) === request) this.pending.delete(key)

        throw error
      },
    )

    this.pending.set(key, request)

    return request
  }

  invalidate(key: Key) {
    this.pending.delete(key)
    this.results.delete(key)
  }

  clear() {
    this.generation += 1
    this.pending.clear()
    this.results.clear()
  }
}
