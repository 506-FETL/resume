import type { ResumeSnapshot } from '@/modules/resume/contracts/history'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import { getSectionLabel } from '@/modules/resume/contracts/fields'
import { fieldLabel } from '@/modules/resume/contracts/field-labels'
import { getOrderedSections } from './utils'

export interface FieldDiff {
  key: string
  label: string
  before: string
  after: string
  kind: 'added' | 'removed' | 'modified'
  photo?: boolean
}

export interface SectionDiff {
  sectionKey: string
  sectionLabel: string
  fields: FieldDiff[]
}

type Row = Record<string, unknown>

function isRecord(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const optionalChoices = new Set([
  'gender',
  'workYears',
  'maritalStatus',
  'politicalStatus',
  'degree',
  'dateEntry',
])

const richFields = new Set([
  'content',
  'description',
  'eduInfo',
  'workInfo',
  'projectInfo',
  'campusInfo',
  'internshipInfo',
])

function valueToText(key: string, value: unknown): string {
  if (value == null || value === '') return ''
  if (optionalChoices.has(key) && value === '不填') return ''
  if (value === 0 && ['expectedSalary', 'heightCm', 'weightKg'].includes(key))
    return ''
  if (key === 'photo')
    return isRecord(value) &&
      typeof value.dataUrl === 'string' &&
      value.dataUrl.startsWith('data:image/jpeg;base64,')
      ? value.dataUrl
      : ''
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (typeof value === 'string') {
    if (key === 'displayType')
      return value === 'text'
        ? '文字'
        : value === 'percentage'
          ? '百分比'
          : value

    return richFields.has(key)
      ? resumeHtmlToText(value).replace(/\u00a0/g, ' ')
      : value.trim()
  }
  if (Array.isArray(value)) {
    if (/duration$/i.test(key) && value.length === 2) {
      return value.some(Boolean)
        ? `${value[0] || '未填写'} 至 ${value[1] || '今'}`
        : ''
    }

    return value.filter(Boolean).join('、')
  }

  return String(value)
}

function recordChange(
  out: FieldDiff[],
  key: string,
  label: string,
  before: string,
  after: string,
  photo = false,
) {
  if (before === after) return

  out.push({
    key,
    label,
    before,
    after,
    kind: !before ? 'added' : !after ? 'removed' : 'modified',
    photo,
  })
}

function entryName(item: Row, index: number) {
  for (const key of [
    'companyName',
    'schoolName',
    'projectName',
    'experienceName',
    'name',
    'label',
  ]) {
    const name = item[key]

    if (typeof name === 'string' && name.trim()) return name.trim()
  }

  return `第 ${index + 1} 项`
}

// 稳定身份用于匹配，不作为简历内容展示。没有身份的旧快照沿用原来的位置。
function compareRows(
  before: Row[],
  after: Row[],
  key: string,
  out: FieldDiff[],
) {
  const ids = before.map((item) => item.entryId)
  const nextIds = after.map((item) => item.entryId)
  const oldIndex = new Map(ids.map((id, index) => [id, index]))

  const useIds =
    ids.every(Boolean) &&
    nextIds.every(Boolean) &&
    oldIndex.size === ids.length &&
    new Set(nextIds).size === nextIds.length &&
    nextIds.some((id) => oldIndex.has(id))

  const matched = new Set<number>()
  const positions: number[] = []
  const group = key === 'customFields' ? '自定义字段 · ' : ''

  function compareItem(a: Row | undefined, b: Row | undefined, index: number) {
    const name = entryName(b ?? a!, index)

    compareObject(
      a ?? {},
      b ?? {},
      out,
      `${key}/${b ? 'after' : 'before'}/${index}`,
      group + name,
    )
  }

  after.forEach((item, index) => {
    const old = useIds ? oldIndex.get(item.entryId) : index

    if (old !== undefined && before[old]) {
      matched.add(old)
      positions.push(old)
    }

    compareItem(old === undefined ? undefined : before[old], item, index)
  })

  before.forEach((item, index) => {
    if (!matched.has(index)) compareItem(item, undefined, index)
  })

  if (positions.some((old, i) => i > 0 && old < positions[i - 1])) {
    const order = (rows: Row[]) => rows.map(entryName).join(' → ')

    recordChange(
      out,
      key + '/order',
      group + '条目顺序',
      order(before),
      order(after),
    )
  }
}

function compareObject(
  before: Row,
  after: Row,
  out: FieldDiff[],
  prefix = '',
  context = '',
) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])

  for (const key of keys) {
    if (key === 'entryId') continue

    const a = before[key]
    const b = after[key]

    if (a === b) continue

    const left = Array.isArray(a) ? a : []
    const right = Array.isArray(b) ? b : []

    if (left.some(isRecord) || right.some(isRecord)) {
      compareRows(left.filter(isRecord), right.filter(isRecord), key, out)
      continue
    }

    const field = key === 'name' && !context ? '姓名' : fieldLabel(key)

    const label = context ? `${context} · ${field}` : field
    const id = `${prefix}/${key}`

    if (key === 'hidden') {
      if (
        prefix &&
        (Object.keys(before).length === 0 || Object.keys(after).length === 0)
      )
        continue
      if (Boolean(a) !== Boolean(b))
        recordChange(out, id, label, a ? '隐藏' : '显示', b ? '隐藏' : '显示')

      continue
    }

    recordChange(
      out,
      id,
      label,
      valueToText(key, a),
      valueToText(key, b),
      key === 'photo',
    )
  }
}

export function diffSnapshots(
  before: ResumeSnapshot,
  after: ResumeSnapshot,
): SectionDiff[] {
  const sections = new Set([
    ...getOrderedSections(after),
    ...getOrderedSections(before),
  ])

  const result: SectionDiff[] = []

  for (const section of sections) {
    const fields: FieldDiff[] = []

    compareObject(before[section] ?? {}, after[section] ?? {}, fields)

    if (fields.length > 0)
      result.push({
        sectionKey: section,
        sectionLabel: getSectionLabel(section),
        fields,
      })
  }

  return result
}

export function totalChangedFields(diffs: SectionDiff[]): number {
  return diffs.reduce((sum, section) => sum + section.fields.length, 0)
}
