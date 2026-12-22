import { createStructuredRequests } from '@/modules/optimization/application/structured'
import { callLLM } from './client'

export { parseLlmJsonObject } from '@/modules/model/contracts/parse-json'

export const {
  runAtsStructured,
  runBulletRewrite,
  runJobDescriptionStructured,
  runJdVariantParse,
  runJdVariantRewrite,
} = createStructuredRequests(callLLM)
