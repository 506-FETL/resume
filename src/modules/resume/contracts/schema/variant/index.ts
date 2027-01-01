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
