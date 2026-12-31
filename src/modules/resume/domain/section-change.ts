import isEqual from 'es-toolkit/compat/isEqual'
import { FORM_DATA_KEYS, type FormDataMap } from '../contracts/fields'
import { normalizeResumeSection } from '../contracts/schema/normalize'
import { resumeSchema } from '../contracts/schema/form'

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

    // 助手没有照片写权限，历史卡片也可能省略照片。
    if ('photo' in section) section.photo = null

    const parsed = resumeSchema.shape[key].safeParse(section)

    if (!parsed.success)
      throw new Error('原修改与当前栏目格式不一致，请在编辑器中核对。')

    if ('photo' in parsed.data && 'photo' in current)
      parsed.data.photo = current.photo

    return parsed.data as FormDataMap[K]
  }

  const proposed = normalize(change.next)
  const changed = !isEqual(current, proposed)

  if (changed && !isEqual(current, normalize(change.expected)))
    throw new Error('要修改的内容已在别处变化，请刷新简历后重新确认。')

  return { proposed, changed }
}
