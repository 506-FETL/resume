import { createRunSources } from '@/modules/assistant/application/run/sources'
import {
  readExperienceSourceMetadata,
  setExperienceRelations,
} from '@/modules/experience/public/sources'

export const { loadRunSources, prepareRunSources, checkRewriteSources } =
  createRunSources({
    metadata: readExperienceSourceMetadata,
    link: setExperienceRelations,
  })
