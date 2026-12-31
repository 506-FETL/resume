import { z } from 'zod'

export const templateAssetHashSchema = z.string().regex(/^[a-f0-9]{64}$/)

export const templateIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(80)

export const templateRefSchema = z
  .object({
    templateId: templateIdSchema,
    templateVersion: z.number().int().positive(),
  })
  .strict()

export type TemplateRef = z.infer<typeof templateRefSchema>
