import { getSectionLabel } from '@/modules/resume/contracts/fields'
import { fieldLabel } from '@/modules/resume/contracts/field-labels'

interface FieldChange {
  path: string // 展示用路径，如 "工作经历 #1 · 公司名称"
  kind: 'added' | 'removed' | 'changed'
  before: string
  after: string
}

const EMPTY = '（空）'

function toDisplay(key: string, value: unknown): string {
  if (key === 'hidden') return value ? '隐藏' : '显示'
  if (key === 'displayType' && value)
    return value === 'percentage' ? '百分比' : '文字'
  if (value == null) return EMPTY
  if (typeof value === 'string')
    return value.replace(/<[^>]+>/g, '').trim() || EMPTY
  if (Array.isArray(value)) return value.filter(Boolean).join(' ~ ') || EMPTY

  return String(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function rows(values: unknown) {
  const result = new Map<
    string | number,
    { row: Record<string, unknown>; ordinal: number }
  >()

  if (Array.isArray(values))
    values.forEach((row, index) => {
      if (!isRecord(row)) return

      // 经历和标签用条目编号匹配，基本信息的自定义字段只按展示位置区分。
      const id = typeof row.entryId === 'string' ? row.entryId : index

      result.set(id, { row, ordinal: index + 1 })
    })

  return result
}

function compareFields(
  prefix: string,
  before: unknown,
  after: unknown,
  changes: FieldChange[],
) {
  const old = isRecord(before) ? before : {}
  const next = isRecord(after) ? after : {}

  for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (key === 'entryId' || (key === 'hidden' && (!before || !after))) continue

    const previous = old[key]
    const current = next[key]

    if (isRecord(previous) || isRecord(current)) continue

    const label = fieldLabel(key)

    if (Array.isArray(previous) || Array.isArray(current)) {
      const left = rows(previous)
      const right = rows(current)

      if (left.size || right.size) {
        const group = key === 'items' ? prefix : label
        const initialCount = changes.length

        for (const id of new Set([...left.keys(), ...right.keys()])) {
          const from = left.get(id)
          const to = right.get(id)

          compareFields(
            `${group} #${to?.ordinal ?? from!.ordinal}`,
            from?.row,
            to?.row,
            changes,
          )
        }

        if (changes.length === initialCount && left.size === right.size) {
          const order = [...right.keys()].map((id) => left.get(id)?.ordinal)

          if (
            order.every(Boolean) &&
            order.some((position, i) => position !== i + 1)
          )
            changes.push({
              path: group + ' · 条目顺序',
              kind: 'changed',
              before: [...left.values()].map((row) => row.ordinal).join(' → '),
              after: order.join(' → '),
            })
        }

        continue
      }
    }

    const from = toDisplay(key, previous)
    const to = toDisplay(key, current)

    if (from === to) continue

    changes.push({
      path: `${prefix} · ${label}`,
      kind: from === EMPTY ? 'added' : to === EMPTY ? 'removed' : 'changed',
      before: from,
      after: to,
    })
  }
}

export function computeFieldDiff(
  sectionKey: string,
  before: unknown,
  after: unknown,
) {
  const changes: FieldChange[] = []

  if (typeof before === 'string' && typeof after === 'string') {
    if (before !== after)
      changes.push({ path: '简历信息', kind: 'changed', before, after })

    return changes
  }

  compareFields(getSectionLabel(sectionKey), before, after, changes)

  return changes
}

// 修改一个字段同时计入新增和删除。
export function fieldDiffStat(
  sectionKey: string,
  before: unknown,
  after: unknown,
): { additions: number; deletions: number } | null {
  const changes = computeFieldDiff(sectionKey, before, after)
  const additions = changes.filter((c) => c.kind !== 'removed').length
  const deletions = changes.filter((c) => c.kind !== 'added').length

  if (additions > 0 || deletions > 0) return { additions, deletions }

  return null
}
