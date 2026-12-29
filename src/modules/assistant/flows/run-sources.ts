import { createRunSources } from '@/modules/assistant/application/run/sources'
import { readExperienceSourceMetadata } from '@/modules/experience/adapters/remote/read-metadata'
import { setExperienceRelations } from '@/modules/experience/adapters/remote/api'

export const { loadRunSources, prepareRunSources, checkRewriteSources } =
  createRunSources({
    metadata: readExperienceSourceMetadata,
    link: setExperienceRelations,
  })
