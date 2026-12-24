import type { FormDataMap } from '../fields'
import { resumeSchema } from './form'
import {
  ensureResumeSectionEntryIds,
  isEntryCollection,
  validEntryIds,
} from './entry-id'
import { normalizeResumeSection, sanitizeDeep } from './normalize'

// 旧记录允许补默认值。助手刚提交的内容必须原样通过结构校验。
export function parseAssistantSection<K extends keyof FormDataMap>(
  key: K,
  input: unknown,
  stored?: unknown,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return { error: 'value 必须是模块的内容对象' }
  if (key === 'basics' && Object.hasOwn(input, 'photo'))
    return { error: '照片请在简历编辑器中选择或替换，AI 工具只修改文字内容' }

  const schema = resumeSchema.shape[key]

  if (Object.keys(input).some((name) => !Object.hasOwn(schema.shape, name)))
    return { error: '模块包含未知字段，请先核对字段结构' }

  for (const [field, value] of Object.entries(input)) {
    if (
      isEntryCollection(key, field) &&
      Array.isArray(value) &&
      !validEntryIds(value, true)
    )
      return { error: '简历条目标识无效或重复，请核对栏目内容。' }
  }

  const merged = {
    ...normalizeResumeSection(key, stored),
    ...sanitizeDeep(input),
  }

  const parsed = schema.safeParse(ensureResumeSectionEntryIds(key, merged))

  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 8)
      .map((i) => i.path.join('.'))
      .join('、')

    return {
      error: `写入【${key}】的数据不符合该模块的字段结构约束，已拒绝写入。请核对 ${issues}`,
    }
  }

  return { data: parsed.data }
}
