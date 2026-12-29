import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import {
  runJobDescriptionStructured,
  parseLlmJsonObject,
} from '@/modules/model/flows/structured'
import useJobDescriptionToolStore from '../store'
import { normalizeJobDescriptionComparisonResult } from '../utils'
import { comparisonSections } from './keywords'

export async function compareJobDescription(
  sessionKey: string,
  resume: ResumeSchema,
  jobDescription: string,
  isCurrent: () => boolean,
) {
  const { content } = await runJobDescriptionStructured(
    comparisonSections(resume),
    jobDescription,
    ({ content }) => {
      if (!isCurrent()) return

      const store = useJobDescriptionToolStore.getState()
      const state = store.sessions[sessionKey]?.analysisState
      const status = content ? 'generating' : 'thinking'

      if (!state || status === state.status) return

      store.update(
        sessionKey,
        { analysisState: { ...state, status } },
        'stream',
      )
    },
  )

  if (!isCurrent()) return

  return normalizeJobDescriptionComparisonResult(parseLlmJsonObject(content))
}
