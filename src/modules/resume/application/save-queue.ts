import { OfflineDocumentConflict } from '../domain/offline-document'

type SaveRequest = () => Promise<void>

/** 每份简历串行保存捕获的快照，其他简历可以独立落盘。 */
export function createResumeSaveQueue() {
  const operations = new Map<string, Promise<void>>()
  const failedRequests = new Map<string, SaveRequest>()

  function capture(resumeId: string, save: SaveRequest): SaveRequest {
    let operation: Promise<void> | null = null

    function persist(): Promise<void> {
      if (operation) {
        // 上一次失败后只有仍占据队尾的原快照允许重试。
        if (failedRequests.get(resumeId) !== persist) return operation
        if (operations.get(resumeId) !== operation) return operation
      }

      failedRequests.delete(resumeId)

      const previous = operations.get(resumeId) ?? Promise.resolve()
      const request = previous.catch(() => undefined).then(save)

      operation = request
      operations.set(resumeId, request)

      request.then(
        () => {
          if (operations.get(resumeId) === request) {
            operations.delete(resumeId)
            failedRequests.delete(resumeId)
          }
        },
        () => {
          // 只重试最新一次失败的请求，旧快照不能覆盖新内容。

          if (operations.get(resumeId) === request)
            failedRequests.set(resumeId, persist)
        },
      )

      return request
    }

    return persist
  }

  async function waitForResumePersist(resumeId: string) {
    const request = operations.get(resumeId)

    try {
      await request
    } catch (error) {
      const latest = operations.get(resumeId)

      if (latest !== request) return latest
      if (error instanceof OfflineDocumentConflict) throw error

      const retry = failedRequests.get(resumeId)

      if (!retry) throw error

      await retry()
    }
  }

  return {
    capture,
    current: (resumeId: string) => operations.get(resumeId),
    waitForResumePersist,
  }
}
