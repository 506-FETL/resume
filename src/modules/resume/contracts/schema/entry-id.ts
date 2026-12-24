import type { ResumeSchema } from './form'
import { resumeEntryIdSchema } from './form/shared'
import { createLegacyResumeEntryId } from '../../../../../supabase/functions/shared/resume-comment-core.ts'

export { createLegacyResumeEntryId }

export interface ResumeEntryIdPatch {
  sectionKey: ResumeEntryCollection['sectionKey']
  collectionKey: ResumeEntryCollection['collectionKey']
  index: number
  entryId: string
}

const RESUME_ENTRY_COLLECTIONS = [
  { sectionKey: 'edu_background', collectionKey: 'items' },
  { sectionKey: 'work_experience', collectionKey: 'items' },
  { sectionKey: 'internship_experience', collectionKey: 'items' },
  { sectionKey: 'campus_experience', collectionKey: 'items' },
  { sectionKey: 'project_experience', collectionKey: 'items' },
  { sectionKey: 'skill_specialty', collectionKey: 'skills' },
  { sectionKey: 'honors_certificates', collectionKey: 'certificates' },
  { sectionKey: 'hobbies', collectionKey: 'hobbies' },
] as const

type ResumeEntryCollection = (typeof RESUME_ENTRY_COLLECTIONS)[number]

export function isEntryCollection(section: string, key: string) {
  return RESUME_ENTRY_COLLECTIONS.some(
    ({ sectionKey, collectionKey }) =>
      section === sectionKey && key === collectionKey,
  )
}

// 新增时允许未分配的条目，显式提供的身份不能被旧数据修复逻辑悄悄替换。
export function validEntryIds(entries: unknown[], allowNew = false) {
  const ids = new Set<string>()

  for (const entry of entries) {
    if (allowNew && isRecord(entry) && !Object.hasOwn(entry, 'entryId'))
      continue

    const id = readEntryId(entry)

    if (!id || ids.has(id) || !isRecord(entry) || entry.entryId !== id)
      return false

    ids.add(id)
  }

  return true
}

// 仅条目内部的字段需要绑定身份。整组替换仍按完整原值比较。
export function matchesEntryTarget(
  source: object,
  path: readonly string[],
  expected: string | undefined,
  fieldLabel?: string,
) {
  const [section, collection, index] = path

  // 自定义信息没有条目 ID，只允许按原位置和唯一标签共同核实。
  if (
    section === 'basics' &&
    collection === 'customFields' &&
    index !== undefined
  ) {
    if (!fieldLabel?.trim() || !/^\d+$/.test(index) || !isRecord(source))
      return false

    const fields = isRecord(source.basics)
      ? source.basics.customFields
      : undefined

    if (!Array.isArray(fields)) return false

    const matches = (value: unknown) =>
      isRecord(value) && value.label === fieldLabel

    return (
      expected === undefined &&
      matches(fields[Number(index)]) &&
      fields.filter(matches).length === 1
    )
  }

  if (index === undefined || !isEntryCollection(section, collection))
    return expected === undefined
  if (!expected || !/^\d+$/.test(index) || !isRecord(source)) return false

  const group = source[section]
  const items = isRecord(group) ? group[collection] : undefined
  const entry = Array.isArray(items) ? items[Number(index)] : undefined

  return isRecord(entry) && entry.entryId === expected && !entry.hidden
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readCollection(
  value: unknown,
  { sectionKey, collectionKey }: ResumeEntryCollection,
): unknown[] {
  if (!isRecord(value)) {
    return []
  }

  const section = value[sectionKey]

  if (!isRecord(section)) {
    return []
  }

  const collection = section[collectionKey]

  return Array.isArray(collection) ? collection : []
}

function readEntryId(value: unknown): string | null {
  if (!isRecord(value)) {
    return null
  }

  const parsed = resumeEntryIdSchema.safeParse(value.entryId)

  return parsed.success ? parsed.data : null
}

function withoutEntryId(value: unknown): unknown {
  if (!isRecord(value)) {
    return value
  }

  const { entryId: _entryId, ...rest } = value

  return rest
}

function createUniqueLegacyEntryId(
  collection: ResumeEntryCollection,
  index: number,
  value: unknown,
  usedIds: Set<string>,
): string {
  const base = createLegacyResumeEntryId({
    sectionKey: collection.sectionKey,
    collectionKey: collection.collectionKey,
    index,
    value: withoutEntryId(value),
  })

  let candidate = base
  let suffix = 1

  while (usedIds.has(candidate)) {
    candidate = `${base}_${suffix}`
    suffix += 1
  }

  return candidate
}

/** 新建独立简历时分配条目身份；同一创建重试可传入稳定生成器。重新打开、上传和历史恢复不能调用。 */
export function cloneResumeWithFreshEntryIds(
  resume: ResumeSchema,
  createId: () => string,
): ResumeSchema {
  const clone = structuredClone(resume)

  for (const collection of RESUME_ENTRY_COLLECTIONS) {
    for (const entry of readCollection(clone, collection)) {
      if (isRecord(entry)) entry.entryId = createId()
    }
  }

  return clone
}

function ensureCollectionEntryIds(
  resume: unknown,
  collection: ResumeEntryCollection,
) {
  const entries = readCollection(resume, collection)
  const usedIds = new Set<string>()

  entries.forEach((entry, index) => {
    if (!isRecord(entry)) {
      return
    }

    const existingId = readEntryId(entry)

    if (existingId && !usedIds.has(existingId)) {
      entry.entryId = existingId
      usedIds.add(existingId)

      return
    }

    const entryId = createUniqueLegacyEntryId(collection, index, entry, usedIds)

    entry.entryId = entryId
    usedIds.add(entryId)
  })
}

export function ensureResumeSectionEntryIds<K extends keyof ResumeSchema>(
  sectionKey: K,
  value: ResumeSchema[K],
): ResumeSchema[K] {
  const resume = { [sectionKey]: value }

  for (const collection of RESUME_ENTRY_COLLECTIONS) {
    if (collection.sectionKey === sectionKey) {
      ensureCollectionEntryIds(resume, collection)
    }
  }

  return value
}

// 物理位置只属于协作文档。投影丢弃顺序标记，未参与该次重排的并发新增保留在末尾。
export function projectEntryOrder<K extends keyof ResumeSchema>(
  key: K,
  section: ResumeSchema[K],
) {
  if (!('_entryOrder' in section)) return section

  const order = section._entryOrder

  delete section._entryOrder

  if (Array.isArray(order)) {
    const rank = new Map(order.map((id, index) => [id, index]))

    const entries = RESUME_ENTRY_COLLECTIONS.find(
      (collection) => collection.sectionKey === key,
    )

    if (entries) {
      const rows = readCollection({ [key]: section }, entries)

      const priority = (value: unknown) =>
        rank.get(readEntryId(value)) ?? order.length

      rows.sort((a, b) => priority(a) - priority(b))
    }
  }

  return section
}

export function hasCompleteResumeEntryIds(value: unknown): boolean {
  return RESUME_ENTRY_COLLECTIONS.every((collection) => {
    const usedIds = new Set<string>()

    return readCollection(value, collection).every((entry) => {
      const entryId = readEntryId(entry)

      if (!entryId || usedIds.has(entryId)) {
        return false
      }

      usedIds.add(entryId)

      return true
    })
  })
}

export function collectMissingResumeEntryIdPatches(
  source: unknown,
  normalized: ResumeSchema,
): ResumeEntryIdPatch[] {
  return RESUME_ENTRY_COLLECTIONS.flatMap((collection) => {
    const sourceEntries = readCollection(source, collection)

    // 只给文档中真实存在的条目补 ID。投影可能已排序或含界面默认行。
    if (!sourceEntries.length) return []

    const raw = isRecord(source) ? source[collection.sectionKey] : undefined
    let normalizedEntries = readCollection(normalized, collection)

    if (isRecord(raw) && '_entryOrder' in raw) {
      normalizedEntries = sourceEntries.map((item) =>
        isRecord(item) ? { ...item } : item,
      )

      ensureCollectionEntryIds(
        {
          [collection.sectionKey]: {
            [collection.collectionKey]: normalizedEntries,
          },
        },
        collection,
      )
    }

    return normalizedEntries.flatMap((entry, index) => {
      const entryId = readEntryId(entry)
      const sourceEntry = sourceEntries[index]

      const sourceEntryId = isRecord(sourceEntry)
        ? sourceEntry.entryId
        : undefined

      if (!entryId || sourceEntryId === entryId) {
        return []
      }

      return [
        {
          sectionKey: collection.sectionKey,
          collectionKey: collection.collectionKey,
          index,
          entryId,
        },
      ]
    })
  })
}

export function applyResumeEntryIdPatches(
  target: unknown,
  patches: ResumeEntryIdPatch[],
) {
  if (!isRecord(target)) {
    return
  }

  for (const patch of patches) {
    const section = target[patch.sectionKey]

    if (!isRecord(section)) {
      continue
    }

    const collection = section[patch.collectionKey]

    if (!Array.isArray(collection)) {
      continue
    }

    const entry = collection[patch.index]

    if (isRecord(entry)) {
      entry.entryId = patch.entryId
    }
  }
}
