import {
  createEvidenceTools as bindTools,
  type EvidenceQueries,
} from '@/modules/assistant/application/agent/evidence/evidence-tools'
import type { ExperienceFileTurn } from '@/modules/assistant/application/agent/reading/experience-file-input'
import type { ExperienceSourceReference } from '@/modules/experience/contracts/types'
import { readExperienceContent } from '@/modules/experience/flows/read-content'

export { createFileTurn } from './file-turn'

import { getAccessibleResumeMetadata } from '@/modules/resume/flows/access'
import { searchExperienceSources } from '@/modules/experience/adapters/remote/api'
import { findPreparation } from '@/modules/optimization/adapters/preparation/storage'
import useUserStore from '@/modules/identity/store'

const queries: EvidenceQueries = {
  captureAccount() {
    const { currentUser, accountRevision } = useUserStore.getState()
    const ownerId = currentUser?.id

    return {
      ownerId,
      current() {
        const active = useUserStore.getState()

        return (
          active.currentUser?.id === ownerId &&
          active.accountRevision === accountRevision
        )
      },
    }
  },
  verifyAccess: getAccessibleResumeMetadata,
  findPreparation,
  search: searchExperienceSources,
  readContent: readExperienceContent,
}

export function createEvidenceTools(
  sources: ExperienceSourceReference[],
  files: ExperienceFileTurn,
) {
  return bindTools(sources, files, queries)
}
