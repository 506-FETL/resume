import {
  FORM_DATA_KEYS,
  type FormDataMap,
  DEFAULT_ORDER,
} from '../../contracts/fields'
import { FORM_FIELD_DEFAULTS, setFormDataField } from '../fields'
import { stableSerialize } from './snapshot'
import type { ResumeSnapshot } from '../../contracts/history'
import { DEFAULT_VISIBILITY } from '@/modules/resume/contracts/schema/visibility'
import {
  migrateOrder,
  migrateVisibility,
} from '@/modules/resume/contracts/schema/legacy-fields'
import { normalizeResumeAppearance } from '@/modules/resume/contracts/schema/config/appearance'
import { normalizeResumeType } from '@/modules/resume/contracts/schema/resume-type'
import { resolveResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

export interface SnapshotFieldConfig {
  default: unknown
  legacyKey?: string
}

export type SnapshotSectionKey = Exclude<
  keyof ResumeSnapshot,
  | 'order'
  | 'visibility'
  | 'type'
  | 'spacing'
  | 'font'
  | 'theme'
  | 'templateBinding'
>

export const SNAPSHOT_FIELD_DEFAULTS: Record<
  SnapshotSectionKey,
  SnapshotFieldConfig
> = FORM_FIELD_DEFAULTS

export function sanitizeDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeDeep(item)) as T
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, sanitizeDeep(item)]),
    ) as T
  }

  return value
}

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
  const { default: defaultValue, legacyKey } = SNAPSHOT_FIELD_DEFAULTS[key]

  const nextValue =
    sourceRecord?.[key] ??
    (legacyKey ? sourceRecord?.[legacyKey] : undefined) ??
    defaultValue

  return sanitizeDeep(nextValue) as ResumeSnapshot[K]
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
