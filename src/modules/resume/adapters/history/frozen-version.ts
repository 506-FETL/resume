import { z } from 'zod'

export const frozenVersion = z.object({
  id: z.number().int().positive(),
  user_id: z.string().min(1),
  resume_id: z.string().min(1),
  version_no: z.number().int().positive(),
  version_name: z.string().nullable(),
  milestone_name: z.string().nullable(),
  description: z.string().nullable(),
  source_type: z.enum([
    'restore',
    'autosave',
    'manual',
    'ai_optimize',
    'import',
  ]),
  status: z.literal('frozen'),
  tags: z.array(z.string()).nullable(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
  content_hash: z.string().nullable(),
  base_updated_at: z.string().nullable(),
  company_id: z.string().nullable(),
  submitted_at: z.string().nullable(),
  document_revision: z.number().int().positive(),
  projection_reference_date: z.iso.date(),
})
