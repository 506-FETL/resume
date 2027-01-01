// 只合并同一轮发往同一账户的读取，结果和在途去重由 Query 管理。
export function batchByOwner<T>(
  limit: number,
  read: (owner: string, ids: string[]) => Promise<Map<string, T>>,
) {
  type Request = {
    id: string
    resolve: (result: T) => void
    reject: (error: unknown) => void
  }

  const groups = new Map<string, Request[]>()

  async function flush(owner: string, requests: Request[]) {
    groups.delete(owner)

    for (let start = 0; start < requests.length; start += limit) {
      const batch = requests.slice(start, start + limit)

      try {
        const results = await read(
          owner,
          batch.map((item) => item.id),
        )

        for (const { id, resolve, reject } of batch) {
          const result = results.get(id)

          if (result === undefined) reject(new Error('响应缺少请求的记录'))
          else resolve(result)
        }
      } catch (error) {
        for (const item of batch) item.reject(error)
      }
    }
  }

  return (owner: string, id: string) =>
    new Promise<T>((resolve, reject) => {
      const requests = groups.get(owner) ?? []

      if (!requests.length) {
        groups.set(owner, requests)
        queueMicrotask(() => flush(owner, requests))
      }

      requests.push({ id, resolve, reject })
    })
}
