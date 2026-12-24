import { z } from 'zod'
import { normalizeResumeType } from './schema/resume-type'

export const savedResumeSchema = z.object({
  resume_id: z.string(),
  updated_at: z.iso.datetime({ offset: true }).nullable(),
  display_name: z.string().nullable(),
  description: z.string().nullable(),
  type: z.string().transform(normalizeResumeType).nullable(),
})

export interface ResumeDocumentWrite {
  config: Record<string, unknown>
  expectedUpdatedAt?: string | null
}
