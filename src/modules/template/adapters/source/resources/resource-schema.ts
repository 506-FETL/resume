import { z } from 'zod'
import { resumeSchema } from '@/modules/resume/contracts/schema/form'
import { visibilityFormsSchema } from '@/modules/resume/contracts/schema/visibility'
import { fontConfigSchema } from '@/modules/resume/contracts/schema/config/font'
import { spacingConfigSchema } from '@/modules/resume/contracts/schema/config/spacing'
import { themeConfigSchema } from '@/modules/resume/contracts/schema/config/theme'
import { templateIdSchema } from '@/modules/template/contracts/identity'
import { assetRefSchema, exampleRefSchema } from '../catalog/catalog-schema'

export const previewSchema = z
  .object({
    templateId: templateIdSchema,
    templateVersion: z.number().int().positive(),
    example: exampleRefSchema,
    appearance: z
      .object({
        theme: themeConfigSchema.strict(),
        font: fontConfigSchema.strict(),
        spacing: spacingConfigSchema.strict(),
      })
      .strict(),
    projectionReferenceDate: z.iso.date(),
    asset: assetRefSchema,
  })
  .strict()

export const catalogItemSchema = z
  .object({
    schemaVersion: z.literal(3),
    renderContract: z.literal('declarative-page@1'),
    previews: z.array(previewSchema).max(30),
    templateId: templateIdSchema,
    name: z.string().min(1).max(100),
    description: z.string().max(500),
    currentVersion: z.number().int().positive(),
    category: z
      .object({
        style: z.string().min(1).max(60),
        layout: z.string().min(1).max(60),
      })
      .strict(),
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
  .strict()

export const exampleSchema = z
  .object({
    exampleId: templateIdSchema,
    version: z.number().int().positive(),
    name: z.string().min(1).max(100),
    projectionReferenceDate: z.iso.date(),
    content: resumeSchema
      .extend({
        order: z
          .array(resumeSchema.keyof())
          .length(Object.keys(resumeSchema.shape).length)
          .refine((order) => new Set(order).size === order.length),
        visibility: visibilityFormsSchema.strict(),
      })
      .strict(),
  })
  .strict()
