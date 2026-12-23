import isEqual from 'lodash/isEqual'
import type { PersistedResumeSnapshot } from '../contracts/schema/persisted'

type Section = keyof PersistedResumeSnapshot

const labels: Record<Section, string> = {
  basics: '基本信息',
  job_intent: '求职意向',
  application_info: '报考信息',
  edu_background: '教育背景',
  work_experience: '工作经历',
  internship_experience: '实习经验',
  campus_experience: '校园经历',
  project_experience: '项目经验',
  skill_specialty: '技能特长',
  honors_certificates: '荣誉证书',
  self_evaluation: '自我评价',
  hobbies: '兴趣爱好',
  order: '栏目顺序',
  visibility: '栏目显示设置',
  type: '简历类型',
  templateBinding: '简历模板',
  spacing: '间距',
  font: '字体',
  theme: '主题',
}

export interface OfflineDocumentWrite {
  base: PersistedResumeSnapshot
  snapshot: PersistedResumeSnapshot
}

export class OfflineDocumentConflict extends Error {
  readonly recover: () => OfflineDocumentWrite

  constructor(section: Section, write: OfflineDocumentWrite) {
    super(
      `另一窗口也修改了「${labels[section]}」。请先复制本页修改，再刷新核对。`,
    )

    this.name = 'OfflineDocumentConflict'
    this.recover = () => structuredClone(write)
  }
}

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

function mergeField(
  key: string,
  base: unknown,
  draft: unknown,
  current: unknown,
  conflict: () => never,
): unknown {
  if (isEqual(base, draft) || isEqual(current, draft)) return current
  if (isEqual(base, current)) return draft

  // 模板标识与版本、照片字节与尺寸必须来自同一次选择。
  if (key === 'templateBinding' || key === 'photo') conflict()

  if (Array.isArray(base) && Array.isArray(draft) && Array.isArray(current))
    return mergeEntries(base, draft, current, conflict)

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
      )

      return value === undefined ? [] : [[field, value]]
    }),
  )
}

export function mergeOfflineDocument(
  write: OfflineDocumentWrite,
  current: PersistedResumeSnapshot,
) {
  const { base, snapshot } = write
  const changes: Partial<PersistedResumeSnapshot> = {}

  for (const section of Object.keys(current) as Section[]) {
    if (
      !base ||
      !snapshot ||
      !Object.hasOwn(base, section) ||
      !Object.hasOwn(snapshot, section)
    )
      throw new Error(
        '缺少简历编辑前后的完整内容，请先复制修改，再重新打开简历。',
      )

    const value = mergeField(
      section,
      base[section],
      snapshot[section],
      current[section],
      () => {
        throw new OfflineDocumentConflict(section, write)
      },
    )

    if (!isEqual(value, current[section]))
      Object.assign(changes, { [section]: value })
  }

  return { changes, merged: { ...current, ...changes } }
}
