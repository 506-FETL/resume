import isEqual from 'es-toolkit/compat/isEqual'
import { FORM_DATA_KEYS, type FormDataMap } from '../contracts/fields'
import { normalizeResumeSection } from '../contracts/schema/normalize'
import { resumeSchema } from '../contracts/schema/form'
import { mergeField } from './field-merge'

export interface SectionChange {
  expected: unknown
  next: unknown
}

export function planSectionChange<K extends keyof FormDataMap>(
  key: K,
  change: SectionChange,
  current: FormDataMap[K],
) {
  if (!FORM_DATA_KEYS.includes(key))
    throw new Error('未找到对应的简历栏目，请核对原修改。')

  function normalize(value: unknown) {
    if (
      value === undefined ||
      (value !== null && (typeof value !== 'object' || Array.isArray(value)))
    )
      throw new Error('缺少修改前后的完整内容，请在编辑器中核对。')

    const section = normalizeResumeSection(key, value)

    const parsed = resumeSchema.shape[key].safeParse(section)

    if (!parsed.success)
      throw new Error('原修改与当前栏目格式不一致，请在编辑器中核对。')

    return parsed.data
  }

  const expected = normalize(change.expected)
  const next = normalize(change.next)

  // 只应用原操作拥有的差异。旧工具记录可能没有照片，不能据此清空现有照片。
  const proposed = mergeField(key, expected, next, current, () => {
    throw new Error('要修改的内容已在别处变化，请核对当前简历和原修改。')
  }) as FormDataMap[K]

  if (
    !isEqual(
      'photo' in proposed ? proposed.photo : null,
      'photo' in current ? current.photo : null,
    )
  )
    throw new Error('照片需要在编辑器中修改。')

  return { proposed, changed: !isEqual(current, proposed) }
}
