export interface ExperienceLocationState {
  sourceId?: string
  versionId?: string
  blockId?: string
}

export function getExperienceTarget(
  search: string,
  state: ExperienceLocationState | null,
) {
  const params = new URLSearchParams(search)

  const target = params.has('sourceId')
    ? {
        sourceId: params.get('sourceId'),
        versionId: params.get('versionId'),
        blockId: params.get('blockId'),
      }
    : state

  if (typeof target?.sourceId !== 'string' || !target.sourceId) return null

  return {
    sourceId: target.sourceId,
    versionId:
      typeof target.versionId === 'string' ? target.versionId : undefined,
    blockId: typeof target.blockId === 'string' ? target.blockId : undefined,
  }
}
