import { RICH_TEXT_FIELDS } from '@/modules/resume/application/document/classify-leaf'
import type { FormDataMap } from '@/modules/resume/contracts/fields'

/**
 * 9 个富文本字段的登记表：section + 相对路径 + 从表单数据读取 HTML 列表的方式。
 *
 * section 级字段返回单个 HTML（relativePath 固定）；
 * 数组项字段对每个 item 返回 `items.<index>.<field>` 的 HTML。
 */
export interface RichFieldEntry {
  sectionKey: keyof FormDataMap
  /** 列出该 section 下所有富文本字段实例（section 级 1 个；数组级每项 1 个）。 */
  list: (
    data: FormDataMap,
  ) => Array<{ relativePath: string; html: string; entryId?: string }>
}

function sectionLevel(
  sectionKey: keyof FormDataMap,
  field: string,
): RichFieldEntry {
  return {
    sectionKey,
    list: (data) => {
      const section = data[sectionKey] as Record<string, unknown> | undefined
      const html = (section?.[field] as string | undefined) ?? ''

      return [{ relativePath: field, html }]
    },
  }
}

function arrayLevel(
  sectionKey: keyof FormDataMap,
  itemKey: string,
  field: string,
): RichFieldEntry {
  return {
    sectionKey,
    list: (data) => {
      const section = data[sectionKey] as Record<string, unknown> | undefined

      const items =
        (section?.[itemKey] as Array<Record<string, unknown>> | undefined) ?? []

      return items.map((item, index) => ({
        entryId: typeof item.entryId === 'string' ? item.entryId : undefined,
        relativePath: `${itemKey}.${index}.${field}`,
        html: (item?.[field] as string | undefined) ?? '',
      }))
    },
  }
}

export const RICH_FIELDS: RichFieldEntry[] = Object.entries(
  RICH_TEXT_FIELDS,
).map(([key, field]) =>
  key.endsWith('_experience') || key === 'edu_background'
    ? arrayLevel(key as keyof FormDataMap, 'items', field)
    : sectionLevel(key as keyof FormDataMap, field),
)
