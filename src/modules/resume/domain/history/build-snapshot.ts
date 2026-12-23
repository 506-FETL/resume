import {
  FORM_DATA_KEYS,
  type FormDataMap,
  DEFAULT_ORDER,
} from '../../contracts/fields'
import { setFormDataField } from '../fields'
import { stableSerialize } from './snapshot'
import type { ResumeSnapshot } from '../../contracts/history'
import { DEFAULT_VISIBILITY } from '@/modules/resume/contracts/schema/visibility'
import {
  readSectionValue,
  migrateOrder,
  migrateVisibility,
} from '@/modules/resume/contracts/schema/legacy-fields'
import { normalizeResumeAppearance } from '@/modules/resume/contracts/schema/config/appearance'
import {
  RESUME_FORM_DEFAULTS,
  sanitizeDeep,
} from '../../contracts/schema/normalize'
import { normalizeResumeType } from '@/modules/resume/contracts/schema/resume-type'
import { resolveResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

export type SnapshotSectionKey = keyof FormDataMap

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function normalizeTags(value: unknown): string[] {
  const source = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[,，]/g)
      : []

  return Array.from(
    new Set(source.map((item) => String(item).trim()).filter(Boolean)),
  )
}

export function getSnapshotSectionValue<K extends SnapshotSectionKey>(
  key: K,
  sourceRecord?: Record<string, unknown>,
): ResumeSnapshot[K] {
  // 快照保留历史栏目的实际内容，进入编辑器时再补齐栏目内部字段。
  return sanitizeDeep(
    readSectionValue(sourceRecord, key) ?? RESUME_FORM_DEFAULTS[key],
  ) as ResumeSnapshot[K]
}

export function buildResumeSnapshot(source: unknown): ResumeSnapshot {
  const sourceRecord = isRecord(source) ? source : undefined

  const orderValue = Array.isArray(sourceRecord?.order)
    ? sourceRecord.order
    : DEFAULT_ORDER

  const visibilityValue = isRecord(sourceRecord?.visibility)
    ? (sourceRecord.visibility as Record<string, boolean>)
    : DEFAULT_VISIBILITY

  const type = normalizeResumeType(sourceRecord?.type)

  const templateBinding = resolveResumeTemplateBinding(
    sourceRecord?.templateBinding ?? sourceRecord?.template_binding,
  )

  const sections = {} as FormDataMap

  for (const key of FORM_DATA_KEYS) {
    setFormDataField(sections, key, getSnapshotSectionValue(key, sourceRecord))
  }

  return {
    ...sections,
    order: migrateOrder(orderValue as string[]),
    visibility: migrateVisibility(visibilityValue),
    type,
    templateBinding,
    ...normalizeResumeAppearance(sourceRecord),
  }
}

export function getOrderedSections(
  snapshot: ResumeSnapshot,
): SnapshotSectionKey[] {
  const merged = ['basics', ...snapshot.order] as SnapshotSectionKey[]

  return Array.from(new Set(merged))
}

export function areSnapshotsEqual(
  left: ResumeSnapshot,
  right?: ResumeSnapshot | null,
) {
  if (!right) {
    return false
  }

  return stableSerialize(left) === stableSerialize(right)
}
