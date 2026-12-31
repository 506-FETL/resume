export type SourceKind = 'files' | 'paste'

export const sourceKey = (owner: string | null) =>
  ['experience-sources', owner] as const

export const listsKey = (owner: string | null) =>
  [...sourceKey(owner), 'list'] as const

export const pageKey = (
  owner: string | null,
  query: string,
  offset: number,
  kind?: SourceKind,
) => [...listsKey(owner), query, kind ?? null, offset] as const

export const metadataKey = (owner: string | null, id: string) =>
  [...sourceKey(owner), 'metadata', id] as const
