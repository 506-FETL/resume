import { queryOptions } from '@tanstack/react-query'
import { batchByOwner } from '@/lib/data/batch'
import { readExperienceSourceMetadata } from '@/modules/experience/adapters/remote/read-metadata'
import type { ExperienceSourceMetadata } from '@/modules/experience/contracts/types'
import { metadataKey } from './pages'

const readMetadata = batchByOwner<ExperienceSourceMetadata | null>(
  100,
  async (owner, ids) => {
    const result = await readExperienceSourceMetadata(ids, undefined, owner)

    const items = new Map<string, ExperienceSourceMetadata | null>(
      result.items.map((item) => [item.id, item]),
    )

    for (const id of result.missingIds) items.set(id, null)

    return items
  },
)

export function metadataQuery(owner: string | null, id: string) {
  return queryOptions({
    queryKey: metadataKey(owner, id),
    enabled: !!owner,
    queryFn: () => {
      if (!owner) throw new Error('请先登录后使用职业档案。')

      return readMetadata(owner, id)
    },
  })
}
