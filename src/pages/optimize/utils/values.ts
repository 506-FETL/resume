import type { SkillItem } from '@/modules/resume/contracts/schema/form/qualifications/skillSpecialty'
import type { ValueType } from '../types'
import { FIELD_LABEL_MAP } from '../const'

export { calculateRating } from '@/modules/optimization/domain/ats/rating'

export function calculateReadabilityRating(score: number) {
  if (score >= 9) return 'text-green-600'
  if (score >= 7) return 'text-emerald-600'
  if (score >= 5) return 'text-yellow-600'
  if (score >= 3) return 'text-orange-600'

  return 'text-red-600'
}

export function getFieldLabel(key: string): string {
  return FIELD_LABEL_MAP[key] || key
}

export function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) return true
  if (typeof value === 'string' && value.trim() === '') return true
  if (Array.isArray(value) && value.length === 0) return true
  if (Array.isArray(value) && value.every((v) => v === '' || v === null))
    return true

  return false
}

export function classifyValue(value: unknown) {
  if (isEmptyValue(value)) return { type: 'empty' } as const

  if (Array.isArray(value)) {
    if (
      value.length === 2 &&
      value.every((v) => typeof v === 'string' || v === null)
    )
      return { type: 'date_range', value } as const

    const first = value[0]

    if (first && typeof first === 'object') {
      if ('label' in first && 'proficiencyLevel' in first)
        return { type: 'skill_list', value: value as SkillItem[] } as const
      if ('name' in first && Object.keys(first).length === 1)
        return {
          type: 'certificate_list',
          value: value as { name: string }[],
        } as const

      return {
        type: 'object_array',
        value: value as Record<string, unknown>[],
      } as const
    }
    if (value.every((v) => typeof v === 'string'))
      return { type: 'string_array', value } as const
  } else if (value && typeof value === 'object') {
    if ('label' in value && 'proficiencyLevel' in value)
      return { type: 'skill_item', value: value as SkillItem } as const

    return { type: 'object', value: value as Record<string, unknown> } as const
  }

  return { type: 'string', value: String(value) } as const
}

export function detectValueType(value: unknown) {
  return classifyValue(value).type
}

export function renderValue(value: unknown): string {
  if (value === null || value === undefined) return '-'
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (typeof value === 'number') return value.toString()
  if (typeof value === 'string') return value || '-'
  if (Array.isArray(value)) return value.join(', ') || '-'

  return JSON.stringify(value)
}

// 渲染预览值
export function renderPreview(value: unknown, valueType: ValueType): string {
  if (isEmptyValue(value)) return '（空）'

  if (valueType === 'html_string') {
    const text = (value as string).replace(/<[^>]*>/g, ' ').trim()

    return text.slice(0, 150) + (text.length > 150 ? '...' : '')
  }

  const field = classifyValue(value)

  switch (field.type) {
    case 'skill_list':
      return field.value
        .map((skill) => `${skill.label}(${skill.proficiencyLevel})`)
        .join('、')
    case 'certificate_list':
      return field.value.map((cert) => cert.name).join('、')
    case 'date_range': {
      const [start, end] = field.value

      return `${start || '未填'} 至 ${end || '至今'}`
    }

    case 'string_array':
      return field.value.join('、')
    case 'object':
    case 'object_array': {
      const str = JSON.stringify(field.value)

      return str.slice(0, 100) + (str.length > 100 ? '...' : '')
    }

    default:
      return String(value)
  }
}

export const callAll =
  <T>(fns: Array<(...args: T[]) => void | undefined>) =>
  (...args: T[]) =>
    fns.forEach((fn) => fn?.(...args))
