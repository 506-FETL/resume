import type { CommentBootstrapResult } from '../../contracts/protocol'

export interface CommentCacheKey {
  versionId: number
  principalKey: string
}

export type CachedCommentBootstrap = Omit<
  CommentBootstrapResult,
  'scopeRealtime' | 'ownerRealtime'
>

export interface CommentCacheEntry {
  protocolVersion: 1
  key: string
  versionId: number
  principalKey: string
  cachedAt: number
  value: CachedCommentBootstrap
}

export interface CommentCacheWriteFence {
  generation: number
}

export interface CommentCacheStorage {
  read(key: string): Promise<CommentCacheEntry | undefined>
  change(
    key: string,
    update: (
      current: CommentCacheEntry | undefined,
    ) => CommentCacheEntry | undefined,
  ): Promise<void>
  remove(key: string): Promise<void>
  removePrincipal(principalKey: string): Promise<void>
}

export interface CursorStorage {
  readonly length: number
  key(index: number): string | null
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface CachePorts {
  now(): number
  open(): Promise<CommentCacheStorage> | null
  local(): CursorStorage | undefined
}
