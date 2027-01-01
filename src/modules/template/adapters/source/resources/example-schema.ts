import { z } from 'zod'
import { resumeSchema } from '@/modules/resume/contracts/schema/form'
import { visibilityFormsSchema } from '@/modules/resume/contracts/schema/visibility'
import { exampleRefSchema } from '../catalog/catalog-schema'

export const exampleSchema = exampleRefSchema.extend({
  name: z.string().min(1).max(100),
  projectionReferenceDate: z.iso.date(),
  content: resumeSchema.extend({
    order: z
      .array(resumeSchema.keyof())
      .length(Object.keys(resumeSchema.shape).length)
      .refine((order) => new Set(order).size === order.length),
    visibility: visibilityFormsSchema,
  }),
})
