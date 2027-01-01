import { z } from 'zod'
import { fontConfigSchema } from '@/modules/resume/contracts/schema/config/font'
import { spacingConfigSchema } from '@/modules/resume/contracts/schema/config/spacing'
import { themeConfigSchema } from '@/modules/resume/contracts/schema/config/theme'
import { templateIdSchema } from '@/modules/template/contracts/identity'
import { assetRefSchema, exampleRefSchema } from '../catalog/catalog-schema'

const previewSchema = z.object({
  templateId: templateIdSchema,
  templateVersion: z.number().int().positive(),
  example: exampleRefSchema,
  appearance: z.object({
    theme: themeConfigSchema,
    font: fontConfigSchema,
    spacing: spacingConfigSchema,
  }),
  projectionReferenceDate: z.iso.date(),
  asset: assetRefSchema,
})

export const catalogItemSchema = z.object({
  schemaVersion: z.literal(3),
  renderContract: z.literal('declarative-page@1'),
  previews: z.array(previewSchema).max(30),
  templateId: templateIdSchema,
  name: z.string().min(1).max(100),
  description: z.string().max(500),
  currentVersion: z.number().int().positive(),
  category: z.object({
    style: z.string().min(1).max(60),
    layout: z.string().min(1).max(60),
  }),
  defaultExample: exampleRefSchema,
  examples: z
    .array(
      exampleRefSchema.extend({
        name: z.string().min(1).max(100),
        description: z.string().max(200),
      }),
    )
    .min(1)
    .max(30),
})
