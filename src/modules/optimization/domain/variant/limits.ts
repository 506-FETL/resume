import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import { VARIANT_FIELD_MAPPINGS } from '@/modules/resume/contracts/schema/variant/fields'

export const MIN_JD_CHARS = 30

export const MIN_KEYWORDS = 3

export const MAX_KEYWORDS = 30

export const MIN_CHANGES = 3

export const MAX_CHANGES = 15

export const MAX_VARIANT_DEPTH = 5

export const REWRITE_AFTER_LENGTH_RATIO = 1.5

/** 可改写字段白名单，与视图、解析和持久化映射共用同一契约。 */
export const FIELD_WHITELIST = Object.entries(VARIANT_FIELD_MAPPINGS).map(
  ([section, mapping]) => ({
    section: section as keyof ResumeSchema,
    fieldPath: mapping.fieldPath,
  }),
)
