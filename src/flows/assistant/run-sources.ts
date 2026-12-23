import { createRunSources } from '@/modules/assistant/application/run/sources'
import { readExperienceSourceMetadata } from '@/composition/experience/sources'
import {
  getExperienceRelations,
  setExperienceRelations,
} from '@/composition/experience/relations'

export const { loadRunSources, prepareRunSources } = createRunSources({
  metadata: readExperienceSourceMetadata,
  relations: getExperienceRelations,
  link: setExperienceRelations,
})
