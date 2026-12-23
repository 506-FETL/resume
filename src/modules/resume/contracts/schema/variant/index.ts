import { z } from 'zod'
import { FORM_DATA_KEYS } from '../../fields'
import { getVariantFieldMapping } from './fields'

export const variantChangeSchema = z
  .object({
    section: z.enum(FORM_DATA_KEYS),
    itemId: z.string().min(1),
    fieldPath: z.string().min(1),
    before: z.string(),
    after: z.string(),
    matchedKeywords: z.array(z.string()).min(1),
    reason: z.string().max(120),
  })
  .refine(
    (change) => {
      const mapping = getVariantFieldMapping(change.section, change.fieldPath)

      return (
        mapping !== undefined &&
        (mapping.collection || change.itemId === 'whole')
      )
    },
    { message: 'JD 改写路径不在白名单内，或整段字段的 itemId 不是 whole' },
  )

// 此处只校验模型输出结构，改写前后的内容差异由优化流程检查。
export const variantMetadataSchema = z.object({
  keywords: z.array(z.string()).max(30),
  changes: z.array(variantChangeSchema).min(3).max(15),
  generatedAt: z.string().datetime(),
  matchRate: z.number().min(0).max(1),
})

export const derivedStatusSchema = z.enum(['generating', 'ready', 'failed'])
