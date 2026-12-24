import { createProofreader } from '@/modules/optimization/application/proofread/request'
import { collectCheckFields } from '@/composition/optimization/content-check'

export const { proofreadResume, buildProofreadFields } = createProofreader(
  collectCheckFields,
  () => import('@/flows/model/client'),
)
