import isEqual from 'es-toolkit/compat/isEqual'
import { isEntryCollection } from '../contracts/schema/entry-id'

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function indexEntries(values: unknown[], conflict: () => never) {
  const entries = new Map<string, Record<string, unknown>>()

  for (const value of values) {
    if (
      !isRecord(value) ||
      typeof value.entryId !== 'string' ||
      !value.entryId ||
      entries.has(value.entryId)
    )
      conflict()

    entries.set(value.entryId, value)
  }

  return entries
}

function mergeEntries(
  base: unknown[],
  draft: unknown[],
  current: unknown[],
  conflict: () => never,
) {
  const before = indexEntries(base, conflict)
  const local = indexEntries(draft, conflict)
  const saved = indexEntries(current, conflict)
  const original = [...before.keys()]
  const requested = [...local.keys()]
  const latest = [...saved.keys()]

  // 列表结构按整体比较，字段始终按条目身份匹配，不能用相同下标推断身份。
  const order = isEqual(original, requested) ? latest : requested

  if (!isEqual(original, latest) && !isEqual(order, latest)) conflict()

  // 已删除的条目也要检查，防止一端删除时丢弃另一端刚写入的内容。
  const entries = new Map<string, unknown>()

  for (const id of new Set([...original, ...order])) {
    entries.set(
      id,
      mergeField(
        'entry',
        before.get(id),
        local.get(id),
        saved.get(id),
        conflict,
      ),
    )
  }

  return order.map((id) => entries.get(id))
}

export function mergeField(
  key: string,
  base: unknown,
  draft: unknown,
  current: unknown,
  conflict: () => never,
  section?: string,
): unknown {
  if (isEqual(base, draft) || isEqual(current, draft)) return current
  if (isEqual(base, current)) return draft

  // 模板标识与版本、照片字节与尺寸必须来自同一次选择。
  if (key === 'templateBinding' || key === 'photo') conflict()

  if (Array.isArray(base) && Array.isArray(draft) && Array.isArray(current)) {
    // 起止日期、自定义字段和排序都没有条目身份。两边改动不同时保留整体冲突。
    if (!section || !isEntryCollection(section, key)) conflict()

    return mergeEntries(base, draft, current, conflict)
  }

  if (!isRecord(base) || !isRecord(draft) || !isRecord(current)) conflict()

  const keys = new Set([
    ...Object.keys(base),
    ...Object.keys(draft),
    ...Object.keys(current),
  ])

  return Object.fromEntries(
    [...keys].flatMap((field) => {
      const value = mergeField(
        field,
        base[field],
        draft[field],
        current[field],
        conflict,
        key,
      )

      return value === undefined ? [] : [[field, value]]
    }),
  )
}
