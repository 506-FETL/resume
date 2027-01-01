import { createProofreader } from '@/modules/optimization/application/proofread/request'
import { collectCheckFields } from '@/modules/optimization/application/content-check'

export const { proofreadResume, buildProofreadFields } = createProofreader(
  collectCheckFields,
  () => import('@/modules/model/flows/client'),
)
