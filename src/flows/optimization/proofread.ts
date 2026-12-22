import { createProofreader } from '@/modules/optimization/application/proofread/request'
import { collectCheckFields } from '@/modules/optimization/adapters/checks/targets'

export const { proofreadResume, buildProofreadFields } = createProofreader(
  collectCheckFields,
  () => import('@/flows/model/client'),
)
