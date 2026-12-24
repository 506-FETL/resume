import type { CommentCacheWriteFence } from './types'

export function createCacheOperations() {
  let cacheMutationGeneration = 0

  const cacheOperationQueues = new Map<string, Promise<void>>()

  function captureCommentCacheWriteFence(): CommentCacheWriteFence {
    return { generation: cacheMutationGeneration }
  }

  function isCommentCacheWriteFenceCurrent(fence: CommentCacheWriteFence) {
    return fence.generation === cacheMutationGeneration
  }

  function advanceCommentCacheMutationGeneration() {
    cacheMutationGeneration += 1
  }

  function enqueueCommentCacheOperation<T>(
    serializedKey: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const previous =
      cacheOperationQueues.get(serializedKey) ?? Promise.resolve()

    const result = previous.then(operation, operation)

    const settled = result.then(
      () => undefined,
      () => undefined,
    )

    cacheOperationQueues.set(serializedKey, settled)

    return result.finally(() => {
      if (cacheOperationQueues.get(serializedKey) === settled)
        cacheOperationQueues.delete(serializedKey)
    })
  }

  return {
    captureCommentCacheWriteFence,
    isCommentCacheWriteFenceCurrent,
    advanceCommentCacheMutationGeneration,
    enqueueCommentCacheOperation,
  }
}
