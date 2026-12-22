import type { ORDERType } from '@/modules/resume/contracts/snapshot'
import type { CheckTarget, CheckSnapshot } from './types'

export type ReadText = (html: string) => string

const excludedKeys = new Set(['entryId', 'hidden', 'photo', 'displayType'])
const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor'])

export function isCheckSectionVisible(
  snapshot: CheckSnapshot,
  section: ORDERType,
): boolean {
  return (
    section === 'basics' ||
    (snapshot.visibility?.[section] !== true &&
      (!snapshot.order || snapshot.order.includes(section)))
  )
}

/** 保留稳定条目身份；路径相对于模块，quote 只包含实际显示的文字。 */
export function collectCheckFields(
  resumeHtmlToText: ReadText,
  snapshot: CheckSnapshot,
): CheckTarget[] {
  const fields: CheckTarget[] = []

  const visit = (
    section: ORDERType,
    value: unknown,
    path: string,
    entryId?: string,
  ) => {
    if (typeof value === 'string') {
      const quote = resumeHtmlToText(value).trim()

      if (!quote) return
      if (
        quote === '不填' &&
        /\/(gender|workYears|maritalStatus|politicalStatus|degree|dateEntry)$/.test(
          path,
        )
      )
        return

      fields.push({ section, path, quote, ...(entryId ? { entryId } : {}) })

      return
    }
    if (!value || typeof value !== 'object') return

    if (Array.isArray(value)) {
      value.forEach((child, index) => {
        const item = child as { hidden?: boolean; entryId?: string } | null

        if (item?.hidden === true) return

        const id = typeof item?.entryId === 'string' ? item.entryId : undefined

        visit(section, child, `${path}/${id ? `@${id}` : index}`, id ?? entryId)
      })

      return
    }

    Object.entries(value).forEach(([key, child]) => {
      if (!excludedKeys.has(key))
        visit(section, child, `${path}/${key}`, entryId)
    })
  }

  const sections = new Set<ORDERType>(['basics', ...(snapshot.order ?? [])])

  sections.forEach((section) => {
    if (isCheckSectionVisible(snapshot, section)) {
      visit(section, snapshot[section], '')
    }
  })

  return fields
}

export function locateTarget(snapshot: CheckSnapshot, target: CheckTarget) {
  if (!isCheckSectionVisible(snapshot, target.section)) return null
  if (!target.path.startsWith('/')) return null

  let value: unknown = snapshot[target.section]
  const keys: (string | number)[] = []

  for (const part of target.path.slice(1).split('/')) {
    if (unsafeKeys.has(part) || excludedKeys.has(part)) return null
    if (!value || typeof value !== 'object') return null
    if ('hidden' in value && value.hidden === true) return null

    let key: string | number = part

    if (Array.isArray(value)) {
      if (part.startsWith('@')) {
        const matches = value
          .map((item, index) => ({ item, index }))
          .filter(({ item }) => item?.entryId === part.slice(1))

        if (matches.length !== 1) return null

        key = matches[0].index
      } else {
        if (!/^(0|[1-9]\d*)$/.test(part)) return null

        key = Number(part)

        // 有稳定身份的条目不得退回数组下标，避免重排后写到另一条。
        if (value[key]?.entryId) return null
      }
    }

    if (!Object.hasOwn(value, key)) return null

    keys.push(key)
    value = (value as Record<string | number, unknown>)[key]
  }

  if (typeof value !== 'string') return null
  if (
    target.entryId &&
    !keys.some((_, i) => target.path.split('/')[i + 1] === `@${target.entryId}`)
  )
    return null

  return { value, keys }
}

export function readCheckTarget(
  snapshot: CheckSnapshot,
  target: CheckTarget,
): string | null {
  return locateTarget(snapshot, target)?.value ?? null
}

/** 完整字段签名不受目标排列与条目重排影响，字段任意修改都会使确认过期。 */
export function checkIssueSignature(
  snapshot: CheckSnapshot,
  targets: CheckTarget[],
): string {
  const values = new Map<string, [ORDERType, string, string | null]>()

  targets.forEach((target) => {
    values.set(JSON.stringify([target.section, target.path]), [
      target.section,
      target.path,
      readCheckTarget(snapshot, target),
    ])
  })

  return JSON.stringify(
    [...values.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, value]) => value),
  )
}
