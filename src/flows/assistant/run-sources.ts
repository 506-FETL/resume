import { createRunSources } from '@/modules/assistant/application/run/sources'
import { readExperienceSourceMetadata } from '@/composition/experience/sources'
import { setExperienceRelations } from '@/composition/experience/relations'

export const { loadRunSources, prepareRunSources, checkRewriteSources } =
  createRunSources({
    metadata: readExperienceSourceMetadata,
    link: setExperienceRelations,
  })
